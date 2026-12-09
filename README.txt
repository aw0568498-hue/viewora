VIEWORA — Public Website Testing Tool
======================================
Naam: Viewora (Google-checked, khali mila)
Kaam: koi bhi website ka link paste karo — tool khud us ke pages gin leta hai
(sitemap + homepage links, max 30), har page check karta hai (khulta hai ya
nahi, kitni speed, kitna size, title), 6 views me dikhata hai (Desktop,
Laptop, Tablet, Android, iPhone, Dark Mode) aur ek report banata hai.

CHALANA (apne PC par):
  1) Node.js install hona chahiye
  2) Isi folder me:  node server.js
  3) Browser me kholo:  http://localhost:8137 (PORT khud set hota hai Render par)

RENDER PAR LIVE KARNA:
  1) Ye folder GitHub repo me upload karo
  2) Render.com > New > Web Service > repo select karo
  3) Build Command: (kuch nahi — koi dependency nahi hai)
     Start Command: node server.js
  4) Deploy — live link mil jayega (masalan viewora.onrender.com)

NOTE: kuch bari websites (Facebook, Google waghera) apne pages ko doosri
site ke andar khulne se rokti hain — un ke views blank aa sakte hain,
lekin page checks (PASS/FAIL, speed) phir bhi theek chalte hain.
