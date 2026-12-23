// Pet Tìm Về — service worker riêng. TỰ SINH bởi tools/web/deploy.mjs, ĐỪNG SỬA TAY.
// Việc làm mới: phiên bản 3d3b58780d53
//
// Flutter 3.50 đã bỏ service worker mặc định của nó, nên mỗi lần mở app đều tải
// lại toàn bộ. Service worker này:
//   - lưu sẵn các tệp của app ngay sau lần mở đầu
//   - lần mở sau: lấy từ bộ nhớ đệm ngay lập tức; mất mạng vẫn mở được app
//   - có bản mới: mã phiên bản đổi → bộ nhớ đệm cũ bị xoá và nạp lại
const VERSION = "3d3b58780d53";
const CACHE = "pettimve-" + VERSION;

// Flutter chọn MỘT trong hai bản CanvasKit tuỳ trình duyệt. Nhận diện bằng đúng cách
// Flutter làm (Intl.v8BreakIterator chỉ có ở Chromium) để không lưu thừa 5–7 MB.
const CHROMIUM = typeof Intl.v8BreakIterator < "u" && typeof Intl.Segmenter < "u";
const PRECACHE = ["assets/AssetManifest.bin","assets/AssetManifest.bin.json","assets/FontManifest.json","assets/NOTICES","assets/assets/fonts/BeVietnamPro-Bold.ttf","assets/assets/fonts/BeVietnamPro-ExtraBold.ttf","assets/assets/fonts/BeVietnamPro-Italic.ttf","assets/assets/fonts/BeVietnamPro-Medium.ttf","assets/assets/fonts/BeVietnamPro-Regular.ttf","assets/assets/fonts/BeVietnamPro-SemiBold.ttf","assets/assets/sqlite/sqflite_sw.js","assets/assets/sqlite/sqlite3.wasm","assets/assets/video/opening.mp4","assets/fonts/MaterialIcons-Regular.otf","assets/fonts/fallback/Roboto-Regular.ttf","assets/packages/cupertino_icons/assets/CupertinoIcons.ttf","assets/packages/flutter_map/lib/assets/flutter_map_logo.png","assets/shaders/ink_sparkle.frag","assets/shaders/stretch_effect.frag","canvaskit/canvaskit.js","canvaskit/canvaskit.wasm","canvaskit/chromium/canvaskit.js","canvaskit/chromium/canvaskit.wasm","favicon.png","flutter.js","flutter_bootstrap.js","icons/Apple-touch-icon-180.png","icons/Icon-192.png","icons/Icon-512.png","icons/Icon-maskable-192.png","icons/Icon-maskable-512.png","index.html","main.dart.js","manifest.json","version.json"].filter((rel) => {
  if (["assets/NOTICES"].includes(rel)) return false;
  if (rel.startsWith("canvaskit/chromium/")) return CHROMIUM;
  if (rel === "canvaskit/canvaskit.js" || rel === "canvaskit/canvaskit.wasm") return !CHROMIUM;
  return true;
});

// Đường dẫn gốc của app, lấy từ chính phạm vi service worker (vd. /pet-tim-ve/app/).
const SCOPE = self.location.pathname.replace(/[^/]*$/, "");

// Bộ emoji: Flutter tải theo từng phần từ Google Fonts (đường dẫn có mã nội dung nên
// không bao giờ đổi). Lưu lại để khỏi tải lặp lại và vẫn có emoji khi mất mạng.
const FONT_ORIGIN = "https://fonts.gstatic.com";
const FONT_CACHE = "pettimve-fonts";

// Số liệu chẩn đoán: hỏi qua tin nhắn "pettimve:stats", xoá qua "pettimve:reset"
// (cũng tự reset khi trình duyệt tạm dừng service worker).
let tuCache = 0;
let tuMang = 0;
let thatBai = 0;
let tuMangGanNhat = [];

function ghiMang(req) {
  tuMang += 1;
  tuMangGanNhat.push(new URL(req.url).pathname.split("/").pop());
  if (tuMangGanNhat.length > 4) tuMangGanNhat.shift();
}

async function luuHet(danhSach) {
  const cache = await caches.open(CACHE);
  const conLai = [];
  // Lưu từng tệp riêng: một tệp lỗi không làm hỏng toàn bộ việc cài đặt.
  await Promise.all(
    danhSach.map(async (rel) => {
      try {
        await cache.add(SCOPE + rel);
      } catch (_) {
        conLai.push(rel);
      }
    }),
  );
  return conLai;
}

/** Cắt một đoạn từ tệp đã lưu: iPhone/Safari luôn hỏi video theo từng đoạn (Range). */
async function catDoan(nguyen, range) {
  const m = /bytes=(\d*)-(\d*)/.exec(range || "");
  if (!m) return nguyen;
  const buf = await nguyen.arrayBuffer();
  const size = buf.byteLength;
  const start = m[1] === "" ? Math.max(0, size - Number(m[2])) : Number(m[1]);
  const end = m[1] !== "" && m[2] !== "" ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start >= size || end < start) {
    return new Response("", { status: 416, headers: { "Content-Range": "bytes */" + size } });
  }
  return new Response(buf.slice(start, end + 1), {
    status: 206,
    statusText: "Partial Content",
    headers: {
      "Content-Type": nguyen.headers.get("Content-Type") || "application/octet-stream",
      "Content-Range": "bytes " + start + "-" + end + "/" + size,
      "Content-Length": String(end - start + 1),
      "Accept-Ranges": "bytes",
    },
  });
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      let con = PRECACHE;
      // Mạng chập chờn lúc cài → thử lại tối đa 3 lượt.
      for (let lan = 0; lan < 3 && con.length; lan += 1) {
        if (lan) await new Promise((r) => setTimeout(r, 1500 * lan));
        con = await luuHet(con);
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k.startsWith("pettimve-") && k !== CACHE && k !== FONT_CACHE).map((k) => caches.delete(k)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data) return;
  if (data.type === "pettimve:stats") {
    event.source.postMessage({ type: "pettimve:stats", version: VERSION, tuCache, tuMang, thatBai, tuMangGanNhat });
  } else if (data.type === "pettimve:reset") {
    tuCache = 0;
    tuMang = 0;
    thatBai = 0;
    tuMangGanNhat = [];
  }
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const trongPhamVi = url.origin === self.location.origin && url.pathname.startsWith(SCOPE);
  if (!trongPhamVi && url.origin !== FONT_ORIGIN) return; // không thuộc app, không đụng tới
  // Không can thiệp vào chính service worker.
  if (trongPhamVi && url.pathname.endsWith("/pettimve-sw.js")) return;

  // Bộ emoji từ Google Fonts: có sẵn thì trả ngay, chưa có thì tải và lưu lại.
  if (!trongPhamVi) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(FONT_CACHE);
        const cached = await cache.match(req);
        if (cached) {
          tuCache += 1;
          return cached;
        }
        try {
          const res = await fetch(req);
          if (res && (res.ok || res.type === "opaque")) await cache.put(req, res.clone());
          ghiMang(req);
          return res;
        } catch (_) {
          thatBai += 1;
          return Response.error();
        }
      })(),
    );
    return;
  }

  // Mở trang: ưu tiên bản mới nhất từ mạng; mất mạng thì dùng bản đã lưu.
  if (req.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(req);
          if (fresh && fresh.ok) {
            const cache = await caches.open(CACHE);
            await cache.put(SCOPE + "index.html", fresh.clone());
          }
          ghiMang(req);
          return fresh;
        } catch (_) {
          const cached = await caches.match(SCOPE + "index.html");
          if (cached) {
            tuCache += 1;
            return cached;
          }
          thatBai += 1;
          return Response.error();
        }
      })(),
    );
    return;
  }

  // Tệp tài nguyên: có sẵn trong bộ nhớ đệm thì trả ngay; chưa có thì lấy từ mạng và lưu lại.
  // Bộ nhớ đệm của một phiên bản không bị ghi đè bởi nội dung khác phiên bản, nên
  // không bao giờ trộn cũ với mới.
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const range = req.headers.get("range");
      const cached = await cache.match(req);
      if (cached) {
        tuCache += 1;
        return range ? catDoan(cached, range) : cached;
      }
      try {
        const res = await fetch(req);
        if (res && res.status === 200 && !range) await cache.put(req, res.clone());
        ghiMang(req);
        return res;
      } catch (_) {
        thatBai += 1;
        return Response.error();
      }
    })(),
  );
});
