document.addEventListener('DOMContentLoaded', async () => {
  const accountEl = document.getElementById('account');
  const avatarFileInput = document.getElementById('avatarFile');
  const previewImg = document.getElementById('preview');
  const msgDiv = document.getElementById('msg');
  const hint = document.getElementById('avatarHint');
  const activityBox = document.getElementById('shareActivity');
  const contestBox = document.getElementById('shareContest');
  const HINT = hint.textContent;

  // ---- limits ----
  const MAX_INPUT_BYTES = 10 * 1024 * 1024; // was 2 MB; the stored result is far smaller (see below)
  const OUT_SIDE = 256;                     // stored picture: 256x256 square, centre-cropped
  const TARGET_BYTES = 40 * 1024;           // encoded size we aim for (typically 10-30 KB)
  const TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif', 'image/bmp'];

  let avatar = '';         // what will be saved
  let avatarChanged = false;

  const say = (text, isError = false) => {
    msgDiv.textContent = text;
    msgDiv.className = isError ? 'err' : '';
  };
  const kb = (dataUrl) => Math.max(1, Math.round((dataUrl.length * 3) / 4 / 1024));

  // ---- load saved settings. The picture is in storage.local now; older versions kept it in storage.sync. ----
  try {
    const [sync, local] = await Promise.all([
      chrome.storage.sync.get(['avatarUrl', 'shareActivity', 'shareContest']),
      chrome.storage.local.get('avatarUrl'),
    ]);
    activityBox.checked = sync.shareActivity !== false;
    contestBox.checked = sync.shareContest !== false;
    avatar = local.avatarUrl || sync.avatarUrl || '';
    if (avatar) previewImg.src = avatar;
  } catch (e) {
    say('Could not read saved settings: ' + e.message, true);
  }

  // ---- extension account (v1.8.1) ----
  chrome.runtime.sendMessage({ type: 'STATUS' }, (r) => {
    if (!r || r.error) accountEl.textContent = 'Not available: ' + ((r && r.error) || 'no response');
    else accountEl.textContent = !r.signedIn ? 'Not signed in' : r.handle ? r.handle : 'Signed in (no username yet)';
  });

  // ---- image -> small square webp ----
  function encode(canvas, type, q) {
    const out = canvas.toDataURL(type, q);
    return out.startsWith('data:' + type) ? out : ''; // browser fell back to PNG: treat as unsupported
  }

  async function processImage(file) {
    if (file.size > MAX_INPUT_BYTES) {
      throw new Error(`That image is ${(file.size / 1048576).toFixed(1)} MB. The limit is 10 MB.`);
    }
    if (file.type && !TYPES.includes(file.type)) {
      throw new Error('Unsupported format. Use PNG, JPG, WebP, GIF, AVIF or BMP.');
    }
    let bmp;
    try {
      bmp = await createImageBitmap(file); // also applies the photo's EXIF rotation
    } catch (e) {
      throw new Error("Couldn't read that image. It may be corrupted or in a format this browser can't open (for example HEIC).");
    }
    const side = Math.min(bmp.width, bmp.height);
    if (!side) throw new Error('That image is empty.');
    const sx = (bmp.width - side) / 2;
    const sy = (bmp.height - side) / 2;

    for (const px of [OUT_SIDE, 192, 128]) {
      const out = Math.min(px, side); // never upscale
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = out;
      canvas.getContext('2d').drawImage(bmp, sx, sy, side, side, 0, 0, out, out);
      for (const q of [0.85, 0.75, 0.62, 0.5]) {
        const url = encode(canvas, 'image/webp', q);
        if (url && url.length * 0.75 <= TARGET_BYTES) { bmp.close && bmp.close(); return url; }
      }
    }
    // WebP unavailable or still too big: flat JPEG at the smallest size is always small enough.
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = Math.min(128, side);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bmp, sx, sy, side, side, 0, 0, canvas.width, canvas.height);
    bmp.close && bmp.close();
    const url = encode(canvas, 'image/jpeg', 0.7);
    if (!url) throw new Error("Couldn't compress that image.");
    return url;
  }

  avatarFileInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    say('Optimizing…');
    hint.textContent = HINT;
    try {
      const url = await processImage(file);
      avatar = url;
      avatarChanged = true;
      previewImg.src = url;
      say('');
      hint.textContent = `${(file.size / 1024 / 1024).toFixed(1)} MB → ${kb(url)} KB (${OUT_SIDE}px max). Click Save to apply.`;
    } catch (err) {
      avatarFileInput.value = '';
      say(err.message, true);
    }
  });

  document.getElementById('save').onclick = async () => {
    try {
      const shareActivity = activityBox.checked;
      const shareContest = contestBox.checked;
      await chrome.storage.sync.set({ shareActivity, shareContest });          // small values only
      await chrome.storage.local.set({ avatarUrl: avatar });               // the picture: no 8 KB cap here
      await chrome.storage.sync.remove('avatarUrl');                        // migrate away from the old, capped location

      let note = '';
      if (avatarChanged) {
        const r = await chrome.runtime.sendMessage({ type: 'AVATAR_SET', avatar });
        if (r && r.error) note = ` (saved here, but couldn't update shared solutions: ${r.error})`;
        else if (r && r.updated) note = ` (updated on ${r.updated} shared solution${r.updated > 1 ? 's' : ''})`;
        avatarChanged = false;
      }
      if (!shareActivity) await chrome.runtime.sendMessage({ type: 'PRESENCE_CLEAR' });
      if (!shareContest) await chrome.runtime.sendMessage({ type: 'CONTEST_CLEAR' });
      say('Saved ✓' + note);
      setTimeout(() => say(''), 3000);
    } catch (err) {
      say('Could not save: ' + err.message, true); // storage errors used to be silent
    }
  };
});
