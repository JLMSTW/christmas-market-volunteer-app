import { h, icon } from '../dom.js';
import { t, errorText } from '../i18n.js';
import { navBar, errorBox } from './common.js';

const ZOOM_STEPS = [1, 1.5, 2, 3];
const zoomByImage = {}; // 換頁回來時保留每張圖的放大程度

// 上傳前把照片縮小：最長邊 2400px、JPEG。手機照片動輒 5MB 以上，縮小後通常不到 1MB
const MAX_SIDE = 2400;
const JPEG_QUALITY = 0.88;

/**
 * 會場地圖：地圖圖片（可放大、看原圖、下載）、Google 地圖按鈕、主要位置。
 * 管理者右上角有「＋」可以上傳，每張圖下方有「刪除」。
 */
export function mapView(data, ctx) {
  const { images, imageError, links, places, canUpload } = data.map;
  const isAdmin = data.user.isAdmin;
  const status = h('div', { class: 'banner-ok', role: 'status', hidden: true });
  const error = errorBox();
  const linkForm = h('div', {});

  const header = h('header', { class: 'bar' },
    h('div', { class: 'card-head' },
      h('h1', {}, t('mapTitle')),
      isAdmin ? addMenu(ctx, canUpload, status, error, linkForm) : null));

  const main = h('main', { class: 'content' }, status, error, linkForm);
  if (imageError) main.append(h('div', { class: 'banner-warn' }, t('mapLoadError')));
  if (images.length === 0 && links.length === 0 && places.length === 0) {
    main.append(h('section', { class: 'card muted' }, t(isAdmin ? 'mapEmptyAdmin' : 'mapEmpty')));
  }
  images.forEach((image) => main.append(mapImageCard(image, isAdmin && canUpload, ctx, error)));
  links.forEach((link) => main.append(linkCard(link, isAdmin, ctx, error)));
  if (places.length) {
    main.append(h('section', { class: 'card' },
      h('h2', {}, t('mapPlaces')),
      places.map((p) => h('div', { class: 'place-row' },
        h('div', { class: 'contact-name' }, p.name),
        p.note ? h('div', { class: 'hint' }, p.note) : null))));
  }

  return [header, main, navBar('map')];
}

function mapImageCard(image, canDelete, ctx, error) {
  const key = image.id || image.src;
  if (zoomByImage[key] === undefined) zoomByImage[key] = 0;

  const img = h('img', { src: image.src, alt: image.title || t('mapImageAlt'), class: 'map-img', loading: 'lazy' });
  const frame = h('div', { class: 'map-frame' }, img);
  const failed = h('p', { class: 'hint', hidden: true }, t('mapImageFailed'));
  img.addEventListener('error', () => { frame.hidden = true; failed.hidden = false; });

  const zoomIn = h('button', { type: 'button', class: 'zoom-btn', 'aria-label': t('mapZoomIn') }, '+');
  const zoomOut = h('button', { type: 'button', class: 'zoom-btn', 'aria-label': t('mapZoomOut') }, '−');
  function applyZoom() {
    img.style.width = ZOOM_STEPS[zoomByImage[key]] * 100 + '%';
    zoomOut.disabled = zoomByImage[key] === 0;
    zoomIn.disabled = zoomByImage[key] === ZOOM_STEPS.length - 1;
  }
  zoomIn.addEventListener('click', () => { zoomByImage[key] = Math.min(zoomByImage[key] + 1, ZOOM_STEPS.length - 1); applyZoom(); });
  zoomOut.addEventListener('click', () => { zoomByImage[key] = Math.max(zoomByImage[key] - 1, 0); applyZoom(); });
  applyZoom();

  let del = null;
  if (canDelete && image.id) {
    del = h('button', { type: 'button', class: 'link link-danger' }, t('mapDelete'));
    del.addEventListener('click', async () => {
      if (!window.confirm(t('mapDeleteConfirm', { title: image.title || t('mapImageAlt') }))) return;
      del.disabled = true;
      error.textContent = '';
      try {
        await ctx.act('adminDeleteMap', { id: image.id });
      } catch (err) {
        error.textContent = mapErrorText(err.code);
        del.disabled = false;
      }
    });
  }

  return h('section', { class: 'card map-card' },
    image.title || del ? h('div', { class: 'card-head' }, h('h2', {}, image.title), del) : null,
    h('div', { class: 'map-wrap' }, frame, h('div', { class: 'zoom-controls' }, zoomIn, zoomOut)),
    failed,
    h('p', { class: 'hint' }, t('mapPinchHint')),
    h('div', { class: 'button-row' },
      h('a', { class: 'btn-soft', href: image.open, target: '_blank', rel: 'noopener' }, t('mapOpen')),
      h('a', { class: 'btn-solid', href: image.download, target: '_blank', rel: 'noopener', download: '' }, t('mapDownload'))));
}

/** 一個連結：整張卡片可以點，管理者多一個「刪除」。 */
function linkCard(link, canDelete, ctx, error) {
  const card = h('div', { class: 'card location link-card' },
    h('a', { class: 'link-main', href: link.url, target: '_blank', rel: 'noopener' },
      icon('pin', 22),
      h('div', { class: 'grow' },
        h('div', { class: 'contact-name' }, link.name),
        h('div', { class: 'hint' }, t('mapLinkOpen'))),
      h('span', { class: 'chevron', 'aria-hidden': 'true' }, '›')));
  if (canDelete) {
    const del = h('button', { type: 'button', class: 'link link-danger' }, t('mapDelete'));
    del.addEventListener('click', async () => {
      if (!window.confirm(t('mapLinkDeleteConfirm', { name: link.name }))) return;
      del.disabled = true;
      error.textContent = '';
      try {
        await ctx.act('adminDeleteMapLink', { name: link.name });
      } catch (err) {
        error.textContent = mapErrorText(err.code);
        del.disabled = false;
      }
    });
    card.append(del);
  }
  return card;
}

// ---- 新增（管理者）----

/** 右上角「＋」：展開選單，選「上傳地圖圖片」或「新增連結」。 */
function addMenu(ctx, canUpload, status, error, linkForm) {
  const menu = h('div', { class: 'add-menu', hidden: true });
  const button = h('button', {
    type: 'button', class: 'icon-btn add-btn', 'aria-label': t('mapAdd'), 'aria-expanded': 'false',
  }, '＋');
  button.addEventListener('click', () => {
    menu.hidden = !menu.hidden;
    button.setAttribute('aria-expanded', String(!menu.hidden));
  });
  const close = () => { menu.hidden = true; button.setAttribute('aria-expanded', 'false'); };

  if (canUpload) {
    const upload = uploadPicker(ctx, status, error, button);
    menu.append(h('button', { type: 'button', class: 'add-menu-item', onclick: () => { close(); upload.click(); } }, t('mapAddImage')), upload);
  }
  menu.append(h('button', {
    type: 'button', class: 'add-menu-item',
    onclick: () => { close(); showLinkForm(ctx, linkForm); },
  }, t('mapAddLink')));

  return h('div', { class: 'add-wrap' }, button, menu);
}

/** 新增連結的表單：名稱＋網址。 */
function showLinkForm(ctx, container) {
  const name = h('input', { id: 'link-name', type: 'text', class: 'field', maxlength: '30', placeholder: t('mapLinkNamePlaceholder') });
  const url = h('input', { id: 'link-url', type: 'url', class: 'field', inputmode: 'url', placeholder: 'https://' });
  const error = errorBox();
  const save = h('button', { type: 'submit', class: 'btn btn-primary grow' }, t('reassignSave'));

  async function onSubmit(e) {
    e.preventDefault();
    error.textContent = '';
    save.disabled = true;
    save.textContent = t('sending');
    try {
      await ctx.act('adminAddMapLink', { name: name.value, url: url.value.trim() });
    } catch (err) {
      error.textContent = mapErrorText(err.code);
      save.disabled = false;
      save.textContent = t('reassignSave');
    }
  }

  container.replaceChildren(h('form', { class: 'card form', onsubmit: onSubmit, novalidate: true },
    h('h2', {}, t('mapAddLink')),
    h('label', { for: 'link-name' }, t('mapLinkName')), name,
    h('label', { for: 'link-url' }, t('mapLinkUrl')), url,
    h('p', { class: 'hint' }, t('mapLinkHint')),
    error,
    h('div', { class: 'button-row' },
      h('button', { type: 'button', class: 'btn btn-outline grow', onclick: () => container.replaceChildren() }, t('reassignCancel')),
      save)));
  name.focus();
}

/** 選照片並上傳。回傳隱藏的 file input，由選單觸發。 */
function uploadPicker(ctx, status, error, button) {
  const input = h('input', { type: 'file', accept: 'image/*', hidden: true });

  input.addEventListener('change', async () => {
    const file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    const title = window.prompt(t('mapTitlePrompt'), file.name.replace(/\.[^.]+$/, ''));
    if (title === null) return; // 按了取消

    button.disabled = true;
    error.textContent = '';
    status.textContent = t('mapUploading');
    status.hidden = false;
    try {
      const { mimeType, data } = await shrinkImage(file);
      await ctx.act('adminUploadMap', { title: title.trim(), mimeType, data });
    } catch (err) {
      status.hidden = true;
      error.textContent = mapErrorText(err.code);
      button.disabled = false;
    }
  });

  return input;
}

/** 縮小照片並轉成 base64。讀不了的格式（例如某些 HEIC）丟出錯誤。 */
async function shrinkImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(Object.assign(new Error('decode'), { code: 'map_unreadable' }));
      el.src = url;
    });
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const g = canvas.getContext('2d');
    g.fillStyle = '#FFFFFF'; // 透明背景的 PNG 轉 JPEG 時用白底
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.drawImage(img, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
    return { mimeType: 'image/jpeg', data: dataUrl.split(',')[1] };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function mapErrorText(code) {
  if (code === 'admin_required') return t('mapNeedAdmin');
  return errorText(code);
}
