# Material Receipt Tracker (নতুন structure)

## GitHub এ আপলোড
Repo `AMG-Outsole-Tracking-` এর পুরনো `index.html` বদলে এই **৫টা ফাইল** একসাথে দাও (সব একই folder এ, আলাদা sub-folder নয়):
`index.html`, `style.css`, `core.js`, `app.js`, `firebase-config.js`

Firebase config `firebase-config.js` এ বসানো আছে, আর কিছু বদলাতে হবে না।

## শুরু করার ক্রম (পুরনো ডেটা আগে মুছে নাও)
1. **Settings → "Shob kichu muchbo"** (পুরনো order, challan সব মুছে যাবে)।
2. **Orders** ট্যাব: template download করে order দাও। নতুন `Color` column আছে: যে article এ একাধিক color (যেমন 200112 Camel / Coyote) শুধু সেখানে color লেখো।
3. **Baseline** ট্যাব: তোমার Baseline ফাইল (Receive Balance + WH Stock + Remarks এ cutoff challan) upload করে Save করো। নিচের "Check" টেবিলে দেখবে প্রতিটা shipment এর Opening received ঠিক আছে কিনা। Receive Balance, Order Qty এর বেশি হলে **লাল warning**।
4. **Receipts Upload** ট্যাব: receive report দাও। "File check" টেবিলে দেখাবে প্রতিটা sheet এর cutoff challan কোথায় পাওয়া গেল, কয়টা skip হলো, কয়টা নতুন count হবে।
5. আর কিছু করতে হয় না — allocation পুরোটা automatic (নিচের নিয়ম)। কোন challan কোথায় বসেছে দেখতে Status এ order এর ওপর ক্লিক করো।

## Allocation নিয়ম (automatic, কোনো manual allocate নেই)
1. Challan এ **PO** থাকলে আগে সেই PO এর order এ যায় (order এর বাকি qty পর্যন্ত)।
2. PO তে না গেলে বা PO এর qty বেশি হলে বাকিটা ওই article এর open order এ **Ex-Factory আগে-পরে (FIFO)** ক্রমে যায়।
3. পরে নতুন PO challan এলে সে আগে তার PO order ধরে, বাকিটা FIFO তে। (সব PO challan আগে বসে, তারপর বাকিগুলো FIFO।)
4. যে qty কোথাও বসে না (কোনো open balance নেই) সেটা **WH Stock**।
5. হিসাব প্রতিবার নতুন করে হয়, তাই challan delete/update বা order add করলে সব নিজে ঠিক হয়ে যায়। Close করা order শুধু close করার আগের challan নেয়।

## Manual adjust (size / onno article / WH Stock)
Auto hishab mile na gele nije thik kora jay: Order e ba WH Stock tab e **Manual adjust**. Ekta jaygar qty onno jaygay nao — **size bodlano** (7 → 7H), **onno article er order** (200454 → 200454W), ba **WH Stock** theke order e / order theke stock e. Adjustment save thake, notun challan upload korleo thake. Size hint er lal note e **Lagbe na (hide)** chaple hint ar ashbe na.

## Article → Item map (fixed)
কোন article এ কোন item (Insocks / Midsole IMEVA / Outsole Rubber) লাগবে তা `Bottom_Local_Supplier_AMG` ফাইলের Sheet6 থেকে app এ আগে থেকেই বসানো (২১টা article)। এর বাইরের item এর challan/stock count হয় না। নতুন article এলে ফাইলে যোগ করে **Settings → Item map file upload** করো। Map এ না থাকা article এর item আগের মতো baseline/sheet থেকে auto ধরা হয়।
Order Qty = PO তে যে actual qty দেবে সেটাই (কোনো % যোগ হয় না)।

## Status এ order এর হিসাব (ক্রম)
Order Qty → Challan Qty → Physical Qty → Challan Short(−)/Excess(+) (Physical − Challan) → Order Short (Order − Physical)।
Order এ ক্লিক করলে নিচে দেখাবে **কোন কোন challan ব্যবহার হয়েছে**: প্রতিটা challan থেকে এই order এ কত Challan/Physical, Short/Excess, PO না FIFO তে বসেছে, challan এর মোট Physical, সব order এ কত use হয়েছে, আর কত বাকি (WH Stock)। Size wise দেখতে "size wise dekho" খোলো।

## Shipment ট্যাব (ক্রম)
Shipment Qty → challan wise Physical, PO, Allocated (PO wise / FIFO) → Short। প্রতিটা article/item এর আলাদা টেবিল, নিচে Excel এ একই (Shipment Summary sheet) ও size wise sheet।

## হিসাবের নিয়ম
- Receive Balance শুধু ওই একটা shipment (Ex-Factory) এর। Opening received = Shipment এর Order Qty − Receive Balance (size wise), order গুলো যে ক্রমে add হয়েছে সেই ক্রমে ভরে।
- Remarks এ দেওয়া cutoff challan পর্যন্ত (ও তার আগের) challan হিসাবে আসে না; তার পরের challan count হয়। Challan no এর `-` / space / বড়-ছোট হাতের অক্ষর মিলানোর সময় ধরা হয় না।
- Cutoff challan sheet এ না পাওয়া গেলে ধরে নেওয়া হয় file টা baseline এর চেয়ে পুরনো, তাই ওই sheet এর সব challan skip। দরকার হলে "tobuo count koro" tick দাও।
- Baseline এ যে article এর যে item (Midsole / Outsole / Insocks) আছে শুধু সেটাই track হয়। Insocks এর baseline পরে দিলে তখন ওগুলো যোগ হবে (চাইলে tick দিয়ে আগেই count করা যায়)।
- WH Stock = যে Received qty কোনো order এ যায়নি (Baseline stock + cutoff এর পরের challan − order এ বসা অংশ)। কোনো shipment না থাকলে stock পড়ে থাকে, নতুন order আসলে নিজে FIFO তে বসে।
- Baseline এর WH Stock সাধারণত আলাদা stock হিসেবে থাকে (কারণ Opening আগেই Order Qty − Receive Balance থেকে ধরা)। চাইলে **Settings → "Baseline er WH Stock o ... FIFO te auto boshao"** চালু করলে ওই stock ও open order এ FIFO তে বসবে।
- Insole আর নেই; Item = Midsole (IMEVA), Outsole (Rubber), Insocks।
- সব হিসাব **Physical (Total Received Good)** দিয়ে; Challan qty শুধু তথ্য।
- Color আলাদা: একাধিক color এর article এ color মিলানো order ছাড়া কিছু বসে না।

## Size mapping (আধা সাইজ মিল)
কিছু article এ (যেমন 200112 Outsole) receive report এর size order এর size থেকে ঠিক আধা সাইজ বেশি (order 7 = report 7.5)। Challan এ PO থাকলে system নিজে order এর সাথে মিলিয়ে এটা ধরে Status / Receipts এর ওপরে লাল note দেয়; "Ei mapping lagao" চাপলে ওই article/item এর challan আবার সঠিক size এ বসে। হাতে ঠিক করতে **Settings → Size mapping**।
Baseline এর WH Stock / Receive Balance এ কোনো shift লাগে না (ধরা হয় ওগুলো order এর size এ)।

## ট্যাব
Status | WH Stock & Coverage (কোন shipment এর জন্য stock আছে / কোন size short) | Shipment | Baseline | Receipts Upload | Orders | Closed | Challan Log | Settings

আগেরমতো: Shipment close, period filter, Manual adjust ("Notun add" দিয়ে আগে receive হয়ে যাওয়া qty হাতে যোগ করা যায়), Excel download।
