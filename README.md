# Outsole Status Tracker

Ekta single-file web app (`index.html`). Data thake Firebase e, host hoy GitHub Pages e.
Firebase config na dile "Local mode" e cholbe (data shudhu oi browser e thake), test er jonno.

## Ki kore

- **Add Orders**: Excel template diye notun order add. Size wise qty-ই Order Qty (kono % nai).
  Same Order No + same Ex-Factory hole jiggesh kore (notun naki merge).
- **Update Receipts**: "AMG ... size wise rcv report" file upload. From/To date dewa A.Date er range er challan nay.
  - `Midsole-*` sheet -> IMEVA, `Rubber-*` / `Outsole-*` sheet -> Rubber
  - Challan Qty = `Total Invoice Qty`, Physical Qty = `Total Received (Good)`
  - Challan no + A.Date dekhe sudhu notun challan add hoy. Same challan, qty alada hole jiggesh kore.
  - Ekoi article e ekadhik sheet thakle jiggesh kore.
  - Challan no er format alada hole alada challan.
  - **PO-NO**: challan e PO-NO te jodi tomar order no thake, oi order e-i jabe (tader moddhe FIFO). PO-NO faka ba kono PO i mile na hole article wise FIFO. Onno PO gulo (system e nai) "Extra" e jay.
  - FIFO: size wise, Ex-Factory date jar age shei order age bhore (tie hole S/N order). Order Qty er beshi gele "Extra" e jay.
- **Status**: Not Received / Partial / Received auto. (Received = je item er sheet ache, tar shob size e Physical >= Order Qty.) Manual override o ache.
- **Compare**: ager Excel er number vs notun hishab.
- **Challan Log**: add howa shob challan, vul hole delete.
- **Download Excel**: ager sheet er moto layout (Total/Balance formula shoho) + "Extra" + "Challan Log" sheet.

## Prothombar setup (app e)

1. **Add Orders** -> "Ager Status file import" -> `GS-PS Outsole Status ... .xlsx` dao -> Import.
2. **Update Receipts** -> rcv report file dao, From/To = December -> Save.
3. **Status** tab e dekho. **Compare** e ager file er sathe tulona.

## Firebase setup (5 minute)

1. https://console.firebase.google.com -> Add project.
2. **Build -> Firestore Database -> Create database** (production mode).
3. **Build -> Authentication -> Get started -> Email/Password -> Enable**. Tarpor **Users -> Add user** diye jara use korbe tader email/password banao.
4. **Project settings -> Your apps -> Web (`</>`)** -> register -> `firebaseConfig` copy koro.
5. `index.html` er ei line ta khujo ar config boshao:
   ```js
   const FIREBASE_CONFIG = { apiKey:"...", authDomain:"...", projectId:"...", storageBucket:"...", messagingSenderId:"...", appId:"..." };
   ```
   (Ba app er **Settings** tab e paste korle ota shudhu oi browser e save hoy.)
6. **Firestore -> Rules** e ei rules publish koro (sudhu login kora user data dekhte/likhte parbe):
   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /{col}/{id} {
         allow read, write: if request.auth != null && col.matches('ost_.*');
       }
     }
   }
   ```

## GitHub Pages

1. GitHub e notun repo (jemon `outsole-tracker`).
2. `index.html` upload koro (root e).
3. **Settings -> Pages -> Deploy from a branch -> main / root -> Save**.
4. 1-2 minute por `https://<username>.github.io/outsole-tracker/` e site ready.
5. Firebase **Authentication -> Settings -> Authorized domains** e `<username>.github.io` add koro.

## Note

- Page CDN theke SheetJS, ExcelJS ar Firebase load kore, tai internet lagbe.
- Data collections: `ost_orders`, `ost_entries`, `ost_meta`.
