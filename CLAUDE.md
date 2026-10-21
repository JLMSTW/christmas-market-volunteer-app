# 聖誕市集志工 App

給 2026 聖誕市集（12/3–12/6）20–30 位志工用的手機網頁 App，加上管理者頁面。
完整規格在 `docs/SDD.md`，動手前先讀；規格與設計稿不一致時，以 SDD 為準。

## 架構

- 前端：純 HTML / CSS / JavaScript，不用框架、不用 build，部署在 GitHub Pages（`web/`）
- 後端：Google Apps Script Web App，綁定在 Google Sheets 總表（`apps-script/`，用 clasp 同步）
- 資料：一份 Google Sheets，12 個分頁，欄位見 SDD 第 4 節

## 目錄

```
web/            前端（GitHub Pages 從這裡發布）
apps-script/    後端程式（clasp push 到 Apps Script）
design/         設計稿，只當參考，不要直接拿來當程式碼
docs/SDD.md     系統設計文件
```

## 一定要遵守

- 前端不直接讀寫 Sheets，所有資料都經過 Apps Script
- 權限只在後端判斷；前端不放密碼、不放完整名單或電話
- 志工只拿得到自己和同組成員的資料；完整名單只給管理者
- 活動名稱、日期、班次時間一律從「設定」分頁讀取，不寫死在程式裡（明年要重複使用）
- 介面文字集中在一個檔案（例如 `web/i18n/zh-Hant.js`），之後可以加法文
- 手機優先：寬度 390px 為基準，按鈕至少 44px 高
- 不在 repo 裡放任何真實志工資料、電話或密碼

## 設計稿

`design/*.dc.html` 是設計稿的畫面檔，用來看版面、顏色、文字。檔內的 `<x-dc>`、`support.js`、`DCLogic` 是設計工具的格式，實作時不要使用。

| 檔案 | 畫面 |
| --- | --- |
| Main | 首頁 |
| Notice | 志工須知 |
| Today | 我的任務 |
| Task | 任務說明 |
| Map | 會場地圖 |
| Report | 回報問題 |
| AdminDay | 管理：全天總覽（總覽預設畫面） |
| AdminOverview | 管理：出勤狀況 |
| AdminSchedule | 管理：排班 |
| AdminReassign | 管理：重新指派 |
| AdminReports | 管理：回報清單 |
| AdminContent | 管理：內容編輯 |

還沒畫：登入、管理者密碼、我的小組。

已知不一致：Report 畫面寫「送出後會傳到負責人的 LINE」，本版沒有 LINE 推播，改成「送出後負責人會在 App 看到」。

**顏色與字體**

| 用途 | 值 |
| --- | --- |
| 主色 | #1E5A43 |
| 主色淺底 | #E8F0EC |
| 背景 | #F3F5F2 |
| 文字 | #1C1F1D |
| 次要文字 | #5C635F |
| 分隔線 | #DDE2DE |
| 警示（紅） | 文字 #8A2A24、底 #FBEDEC、紅點 #B3261E |
| 提醒（黃） | 文字 #6A4100、底 #FFF4E0 |
| 字體 | Noto Sans TC 400 / 500 / 700 |
| 卡片 | 白底、圓角 16px |

## 建議開發順序

1. 建立 Google Sheets 總表與 12 個分頁，填幾筆假資料
2. Apps Script：登入（姓名＋手機末 4 碼）、讀取自己的任務
3. 前端：登入、首頁、我的任務、任務說明
4. 簽到、確認、回報
5. 管理頁面：總覽、排班、重新指派、回報清單、內容編輯
6. PDF、PWA（加到主畫面）、斷線暫存
7. 部署到 GitHub Pages，找幾位志工試用

## 協作方式

- Jenny 會自己修改文字；改她寫的內容時只調整結構和格式，不改用字
- 介面文字用繁體中文，語氣直接、簡短
- commit 訊息用 conventional commits 格式
