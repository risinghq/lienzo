// The site's tokens (apps/site/src/tokens.css), copied because the Worker
// serves its pages without the site's stylesheet, whose file name is hashed.
export const STYLE = `:root{color-scheme:dark;--canvas:#08090a;--surface:#111214;--ink-strong:#f7f8f8;--ink:#d0d6e0;--ink-muted:#8a8f98;--line:rgb(255 255 255/8%);--line-strong:rgb(255 255 255/14%);--accent:#7c8cff;--accent-ink:#0b0c14}
body{background:var(--canvas);color:var(--ink);font:15px/1.5 Inter,-apple-system,"Segoe UI",sans-serif;margin:3rem auto;max-width:44rem;padding:0 1.5rem}
h1,h2{color:var(--ink-strong);font-weight:600;letter-spacing:-.01em}h1{font-size:1.5rem}h2{font-size:1.1rem;margin-top:2.5rem}
a{color:var(--accent)}pre{background:var(--surface);border:1px solid var(--line-strong);border-radius:8px;padding:1rem;overflow:auto}
input{background:var(--surface);border:1px solid var(--line-strong);border-radius:5px;color:inherit;font:inherit;padding:.4rem .6rem}
button{background:var(--accent);border:0;border-radius:5px;color:var(--accent-ink);cursor:pointer;font:inherit;font-weight:600;padding:.4rem .9rem}
ul.list{list-style:none;margin:0;padding:0}ul.list li{border-bottom:1px solid var(--line);display:flex;justify-content:space-between;padding:.7rem 0}
form.row{display:flex;flex-wrap:wrap;gap:.6rem}.muted{color:var(--ink-muted)}`;
