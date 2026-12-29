window.__ModuleLoader__.load({
  id: '@jiayuanzhang-space/dsh-java-console',
  factory(require) {
    const React = require('react')
    const { useEffect, useMemo, useRef, useState } = React
    const h = React.createElement
    const API = '/api/dsh-java-console'
    const STORE_PREFIX = 'dsh-java-console:groups:v1:'
    const ACTIVE = new Set(['queued', 'building', 'starting', 'running'])
    const STATUS_TEXT = {
      stopped: '已停止',
      queued: '排队中',
      building: '构建中',
      starting: '启动中',
      running: '运行中',
      failed: '启动失败',
      blocked: '端口占用',
    }

    const ICONS = {
      play: 'M8 5v14l11-7z',
      stop: 'M6 6h12v12H6z',
      restart:
        'M17.65 6.35C16.2 4.9 14.21 4 12 4c-4.42 0-8 3.58-8 8s3.58 8 8 8c3.73 0 6.84-2.55 7.73-6h-2.09c-.82 2.33-3.04 4-5.64 4-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z',
      debug:
        'M20 8h-2.81a5.985 5.985 0 0 0-1.82-1.96L17 4.41 15.59 3l-2.17 2.17C12.96 5.06 12.49 5 12 5s-.96.06-1.42.17L8.41 3 7 4.41l1.62 1.63C7.88 6.55 7.26 7.22 6.81 8H4v2h2.09c-.05.33-.09.66-.09 1v1H4v2h2v1c0 .34.04.67.09 1H4v2h2.81c1.04 1.79 2.97 3 5.19 3s4.15-1.21 5.19-3H20v-2h-2.09c.05-.33.09-.66.09-1v-1h2v-2h-2v-1c0-.34-.04-.67-.09-1H20V8zm-6 8h-4v-2h4v2zm0-4h-4v-2h4v2z',
      refresh:
        'M17.65 6.35C16.2 4.9 14.21 4 12 4c-4.42 0-7.99 3.58-8 8s3.58 8 8 8c3.73 0 6.84-2.55 7.73-6h-2.09c-.82 2.33-3.04 4-5.64 4-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z',
      plus: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
      edit:
        'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a.996.996 0 0 0 0-1.41l-2.34-2.34a.996.996 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z',
      close:
        'M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
      folder:
        'M10 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z',
      chevd: 'M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6z',
      chevr: 'M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z',
      search:
        'M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z',
      fork:
        'M14 4l2.29 2.29-2.88 2.88 1.42 1.42 2.88-2.88L20 10V4h-6zm-4 0H4v6l2.29-2.29 4.71 4.7V20h2v-8.41l-5.29-5.3L10 4z',
      settings:
        'M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.07-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.61-.22l-2.39 1a7.4 7.4 0 0 0-1.62-.94l-.36-2.54a.5.5 0 0 0-.49-.42h-3.84a.5.5 0 0 0-.49.42l-.36 2.54a7.4 7.4 0 0 0-1.62.94l-2.39-1a.5.5 0 0 0-.61.22L3.59 8.84a.5.5 0 0 0 .12.64l2.03 1.58a7.43 7.43 0 0 0 0 1.88L3.71 14.52a.5.5 0 0 0-.12.64l1.92 3.32a.5.5 0 0 0 .61.22l2.39-1a7.4 7.4 0 0 0 1.62.94l.36 2.54a.5.5 0 0 0 .49.42h3.84a.5.5 0 0 0 .49-.42l.36-2.54a7.4 7.4 0 0 0 1.62-.94l2.39 1a.5.5 0 0 0 .61-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58zM12 15.6A3.6 3.6 0 1 1 15.6 12 3.6 3.6 0 0 1 12 15.6z',
      trash:
        'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM8 9h8v10H8V9zm7.5-5l-1-1h-5l-1 1H5v2h14V4h-3.5z',
    }

    const CSS = `
    .jc-root{
      --jc-bg:var(--dsw-alias-bg-base,#1e1f22);
      --jc-panel:var(--dsw-specific-sidebar-fill,var(--dsw-alias-bg-layer-1,#2b2d30));
      --jc-panel-2:var(--dsw-alias-bg-layer-2,#303238);
      --jc-panel-3:var(--dsw-alias-bg-layer-3,#35373d);
      --jc-line:var(--dsw-alias-border-l2,#3c3f41);
      --jc-line-soft:var(--dsw-alias-border-l1,#2f3136);
      --jc-border-strong:color-mix(in srgb,var(--jc-text) 20%,transparent);
      --jc-console:var(--dsw-alias-bg-base,#1b1c1f);
      --jc-text:var(--dsw-alias-label-primary,#dfe1e5);
      --jc-text-2:var(--dsw-alias-label-secondary,#9da2ab);
      --jc-muted:var(--jc-text-2);
      --jc-subtle:var(--dsw-alias-label-tertiary,#727780);
      --jc-console-text:color-mix(in srgb,var(--jc-text) 86%,var(--jc-text-2));
      --jc-hover:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.06));
      --jc-active:var(--dsw-alias-interactive-bg-active,rgba(255,255,255,.1));
      --jc-field-bg:color-mix(in srgb,var(--jc-bg) 92%,var(--jc-text));
      --jc-field-hover:color-mix(in srgb,var(--jc-bg) 86%,var(--jc-text));
      --jc-blue:#3b82f6;
      --jc-blue-hi:#60a5fa;
      --jc-accent-text:color-mix(in srgb,var(--jc-blue) 72%,var(--jc-text));
      --jc-selected:color-mix(in srgb,var(--jc-blue) 24%,var(--jc-panel));
      --jc-on-accent:#fff;
      --jc-green:var(--dsw-alias-state-success-primary,#22c55e);
      --jc-red:var(--dsw-alias-state-error-primary,#e16b6b);
      --jc-amber:var(--dsw-alias-state-warn-primary,#dcb45c);
      --jc-green-text:color-mix(in srgb,var(--jc-green) 66%,var(--jc-text));
      --jc-red-text:color-mix(in srgb,var(--jc-red) 68%,var(--jc-text));
      --jc-amber-text:color-mix(in srgb,var(--jc-amber) 68%,var(--jc-text));
      --jc-purple:#8b6bd8;
      --jc-purple-text:color-mix(in srgb,var(--jc-purple) 58%,var(--jc-text));
      --jc-green-soft:color-mix(in srgb,var(--jc-green) 15%,transparent);
      --jc-red-soft:color-mix(in srgb,var(--jc-red) 14%,transparent);
      --jc-amber-soft:color-mix(in srgb,var(--jc-amber) 14%,transparent);
      --jc-purple-soft:color-mix(in srgb,var(--jc-purple) 15%,transparent);
      --jc-focus-ring:color-mix(in srgb,var(--jc-blue) 55%,transparent);
      --jc-focus-soft:color-mix(in srgb,var(--jc-blue) 22%,transparent);
      --jc-ico-run-fill:var(--jc-green);
      --jc-ico-run-stroke:color-mix(in srgb,var(--jc-green) 75%,white);
      --jc-ico-run-leaf:#fff;
      --jc-ico-run-vein:var(--jc-green);
      --jc-ico-busy-fill:color-mix(in srgb,var(--jc-amber) 22%,var(--jc-panel));
      --jc-ico-busy-stroke:color-mix(in srgb,var(--jc-amber) 68%,var(--jc-text));
      --jc-ico-busy-ink:var(--jc-amber-text);
      --jc-ico-error-fill:color-mix(in srgb,var(--jc-red) 22%,var(--jc-panel));
      --jc-ico-error-stroke:color-mix(in srgb,var(--jc-red) 58%,var(--jc-text));
      --jc-ico-error-ink:var(--jc-red-text);
      --jc-ico-stop-fill:color-mix(in srgb,var(--jc-text) 7%,var(--jc-panel));
      --jc-ico-stop-stroke:color-mix(in srgb,var(--jc-text) 30%,transparent);
      --jc-ico-stop-leaf:color-mix(in srgb,var(--jc-text-2) 88%,var(--jc-text));
      --jc-ico-stop-vein:var(--jc-panel);
      --jc-mono:"JetBrains Mono","Cascadia Mono",Consolas,"Courier New",monospace;
      --jc-ui:var(--dsw-font-family,"Inter","Segoe UI","Microsoft YaHei UI",system-ui,sans-serif);
      position:relative;display:flex;height:100%;min-height:0;min-width:0;overflow:hidden;
      color-scheme:inherit;color:var(--jc-text);background:var(--jc-bg);
      font-family:var(--jc-ui);font-size:13px;line-height:1.4;-webkit-font-smoothing:antialiased;
    }
    .jc-root *{box-sizing:border-box}
    .jc-root button,.jc-root input{font:inherit}
    .jc-icon{display:block;flex:none}
    .jc-side{width:clamp(274px,24%,370px);min-width:220px;max-width:42%;flex:none;display:flex;flex-direction:column;min-height:0;background:var(--jc-panel);border-right:1px solid var(--jc-line)}
    .jc-side-head{height:42px;flex:none;display:flex;align-items:center;gap:7px;padding:0 9px 0 15px;border-bottom:1px solid var(--jc-line-soft)}
    .jc-title{font-size:13px;font-weight:600;letter-spacing:.01em;color:var(--jc-text)}
    .jc-count{font-size:11px;color:var(--jc-muted);border:1px solid var(--jc-line);border-radius:9px;padding:0 6px;line-height:17px;min-width:20px;text-align:center}
    .jc-spacer{flex:1;min-width:0}
    .jc-ib{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:1px solid transparent;border-radius:6px;background:transparent;color:var(--jc-text-2);cursor:pointer;transition:background .12s,color .12s,border-color .12s}
    .jc-ib:hover:not(:disabled){background:var(--jc-hover);color:var(--jc-text)}
    .jc-ib:focus-visible{outline:none;box-shadow:0 0 0 2px var(--jc-focus-ring)}
    .jc-ib:disabled{opacity:.28;cursor:default}
    .jc-ib.jc-play{color:var(--jc-green)}
    .jc-ib.jc-stopbtn{color:var(--jc-red)}
    .jc-ib.jc-restart{color:var(--jc-text-2)}
    .jc-ib.jc-debugbtn{color:var(--jc-purple-text)}
    .jc-ib.jc-editbtn{width:24px;height:24px;color:var(--jc-muted)}
    .jc-ib.jc-delbtn{width:24px;height:24px;color:var(--jc-muted)}
    .jc-ib.jc-delbtn:hover:not(:disabled){color:var(--jc-red-text);background:var(--jc-red-soft)}
    .jc-newbtn{display:inline-flex;align-items:center;gap:2px;height:26px;padding:0 7px 0 4px;border:1px solid var(--jc-line);border-radius:6px;background:transparent;color:var(--jc-text-2);font-size:11px;cursor:pointer;white-space:nowrap;transition:background .12s,color .12s,border-color .12s}
    .jc-newbtn:hover:not(:disabled){background:var(--jc-hover);color:var(--jc-text);border-color:var(--jc-border-strong)}
    .jc-newbtn:focus-visible{outline:none;box-shadow:0 0 0 2px var(--jc-focus-ring)}
    .jc-newbtn:disabled{opacity:.3;cursor:default}
    .jc-tree{flex:1;min-height:0;overflow:auto;padding:5px 0 12px}
    .jc-row{display:flex;align-items:center;height:28px;white-space:nowrap;cursor:pointer;user-select:none;outline:none}
    .jc-row:hover{background:var(--jc-hover)}
    .jc-row:focus-visible{box-shadow:inset 0 0 0 1px var(--jc-blue)}
    .jc-root-row{padding:0 10px 0 11px;gap:5px;color:var(--jc-text);font-weight:500}
    .jc-chev{width:16px;height:20px;display:inline-flex;align-items:center;justify-content:center;color:var(--jc-text-2);flex:none}
    .jc-root-row>.jc-sw>svg{color:var(--jc-green)}
    .jc-sw{display:inline-flex;align-items:center;justify-content:center;width:19px;height:20px;flex:none}
    .jc-grow{position:relative;padding:0 4px 0 23px;gap:4px;font-size:13px}
    .jc-grow .jc-sw{color:var(--jc-green)}
    .jc-ganame{min-width:0;overflow:hidden;text-overflow:ellipsis;color:var(--jc-text)}
    .jc-gcount{font-size:11px;color:var(--jc-subtle);margin-left:2px}
    .jc-gactions{margin-left:auto;display:inline-flex;align-items:center;gap:0;opacity:.55;transition:opacity .12s}
    .jc-grow:hover .jc-gactions,.jc-grow:focus-within .jc-gactions{opacity:1}
    .jc-gactions .jc-ib{width:24px;height:24px}
    .jc-gactions .jc-ib.jc-play{color:var(--jc-green-text)}
    .jc-gactions .jc-ib.jc-stopbtn{color:var(--jc-red-text)}
    .jc-srow{display:flex;align-items:center;gap:6px;height:30px;padding:0 9px 0 47px;cursor:grab;user-select:none;outline:none;white-space:nowrap;position:relative}
    .jc-srow:active{cursor:grabbing}
    .jc-srow:hover{background:var(--jc-hover)}
    .jc-srow:focus-visible{box-shadow:inset 0 0 0 1px var(--jc-blue)}
    .jc-srow.jc-selected,.jc-srow.jc-selected:hover{background:var(--jc-selected);color:var(--jc-text)}
    .jc-srow.jc-selected::before{content:"";position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--jc-blue-hi)}
    .jc-sglyph{display:inline-flex;width:21px;height:21px;align-items:center;justify-content:center;flex:none}
    .jc-sglyph.jc-pulse svg{animation:jc-pulse 1.1s ease-in-out infinite}
    .jc-sglyph[data-status="running"]{filter:drop-shadow(0 0 4px color-mix(in srgb, var(--jc-green) 24%, transparent))}
    .jc-spring-mark{filter:drop-shadow(0 1px 1px rgba(0,0,0,.28))}
    @keyframes jc-pulse{0%,100%{opacity:.55;transform:scale(.92)}50%{opacity:1;transform:scale(1.03)}}
    .jc-sname{overflow:hidden;text-overflow:ellipsis;min-width:0}
    .jc-sport{color:var(--jc-accent-text);font-size:12px;flex:none}
    .jc-selected .jc-sport{color:var(--jc-accent-text)}
    .jc-row-debug{display:inline-flex;align-items:center;flex:none;margin-left:2px;color:var(--jc-purple-text)}
    .jc-selected .jc-row-debug{color:var(--jc-purple-text)}
    .jc-side-foot{height:29px;flex:none;display:flex;align-items:center;gap:7px;padding:0 12px;border-top:1px solid var(--jc-line-soft);color:var(--jc-subtle);font-size:11px;white-space:nowrap;overflow:hidden}
    .jc-side-foot b{color:var(--jc-text-2);font-weight:500;overflow:hidden;text-overflow:ellipsis}
    .jc-side-foot span:last-child{overflow:hidden;text-overflow:ellipsis}
    .jc-select{width:100%;height:32px;border:1px solid var(--jc-line);border-radius:5px;background:var(--jc-field-bg);color:var(--jc-text);outline:none;padding:0 7px;font-size:13px}
    .jc-select:focus{border-color:var(--jc-blue);box-shadow:0 0 0 1px var(--jc-focus-soft)}
    .jc-settings-summary{padding:8px 10px;margin:2px 0 10px;border:1px solid var(--jc-line);border-radius:6px;background:var(--jc-field-bg);color:var(--jc-text-2);font-size:12px;line-height:1.65}
    .jc-settings-summary b{color:var(--jc-text);font-weight:500}
    .jc-settings-links{display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px;margin-top:10px;padding-top:9px;border-top:1px solid var(--jc-line-soft);color:var(--jc-subtle);font-size:11px}
    .jc-settings-links a{color:var(--jc-accent-text);text-decoration:none;border-bottom:1px dashed currentColor}
    .jc-fork-fab{position:absolute;z-index:180;display:inline-flex;align-items:center;gap:5px;height:29px;padding:0 10px;border:1px solid var(--jc-blue);border-radius:6px;background:var(--jc-panel-2);color:var(--jc-text);box-shadow:0 5px 18px rgba(0,0,0,.4);font-size:12px;font-weight:500;cursor:pointer;white-space:nowrap}
    .jc-fork-fab:hover:not(:disabled){background:var(--jc-selected)}
    .jc-fork-fab:disabled{opacity:.6;cursor:default}
    .jc-empty-side{padding:22px 14px;color:var(--jc-muted);font-size:12px;line-height:1.7}
    .jc-main{flex:1;min-width:0;min-height:0;display:flex;flex-direction:column;background:var(--jc-console)}
    .jc-main-head{height:42px;flex:none;display:flex;align-items:center;gap:9px;padding:0 11px;border-bottom:1px solid var(--jc-line);background:var(--jc-panel-2)}
    .jc-actions{display:flex;align-items:center;gap:1px}
    .jc-vr{width:1px;height:20px;background:var(--jc-line);margin:0 5px}
    .jc-service-title{display:flex;align-items:center;gap:6px;min-width:0;margin-left:3px}
    .jc-service-title b{font-size:13px;font-weight:600;color:var(--jc-text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .jc-service-title .jc-sglyph{width:21px}
    .jc-port{font-family:var(--jc-mono);font-size:12px;color:var(--jc-accent-text);flex:none}
    .jc-pill{display:inline-flex;align-items:center;gap:5px;border-radius:9px;padding:1px 8px;font-size:11px;white-space:nowrap;color:var(--jc-text-2);flex:none}
    .jc-pill[data-status="running"]{color:var(--jc-green-text);background:var(--jc-green-soft)}
    .jc-pill[data-status="starting"],.jc-pill[data-status="building"],.jc-pill[data-status="queued"]{color:var(--jc-amber-text);background:var(--jc-amber-soft)}
    .jc-pill[data-status="failed"],.jc-pill[data-status="blocked"]{color:var(--jc-red-text);background:var(--jc-red-soft)}
    .jc-pill i{width:6px;height:6px;border-radius:50%;background:currentColor;display:inline-block;flex:none}
    .jc-pill[data-status="starting"] i,.jc-pill[data-status="building"] i,.jc-pill[data-status="queued"] i{background:transparent;border:1.5px solid currentColor;border-top-color:transparent;width:9px;height:9px;animation:jc-spin .8s linear infinite}
    @keyframes jc-spin{to{transform:rotate(360deg)}}
    .jc-meta{color:var(--jc-subtle);font-size:11px;display:flex;align-items:center;gap:11px;white-space:nowrap;overflow:hidden}
    .jc-meta code{font-family:var(--jc-mono);font-size:11px;color:var(--jc-text-2)}
    .jc-main-empty{flex:1;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:10px;padding:30px;text-align:center;color:var(--jc-muted);background:radial-gradient(ellipse at 50% 28%,color-mix(in srgb, var(--jc-blue) 8%, transparent),transparent 52%),var(--jc-console)}
    .jc-main-empty .jc-bigicon{width:52px;height:52px;border-radius:14px;background:var(--jc-panel-2);border:1px solid var(--jc-line);display:flex;align-items:center;justify-content:center;color:var(--jc-accent-text)}
    .jc-main-empty h2{margin:4px 0 0;color:var(--jc-text);font-size:15px;font-weight:600}
    .jc-main-empty p{margin:0;max-width:480px;line-height:1.7;font-size:12px}
    .jc-prompt-btn{margin-top:6px;border:1px solid var(--jc-blue);background:var(--jc-blue);color:var(--jc-on-accent);border-radius:6px;padding:6px 15px;cursor:pointer}
    .jc-prompt-btn:hover:not(:disabled){filter:brightness(1.08)}
    .jc-prompt-btn:disabled{opacity:.5}
    .jc-errorbar{flex:none;display:flex;align-items:center;gap:8px;padding:7px 12px;border-bottom:1px solid color-mix(in srgb, var(--jc-red) 35%, transparent);background:color-mix(in srgb, var(--jc-red) 16%, var(--jc-panel-2));color:var(--jc-red-text);font-size:12px;line-height:1.5}
    .jc-errorbar b{color:var(--jc-red-text)}
    .jc-errorbar .jc-grow-x{flex:1}
    .jc-logbar{height:35px;flex:none;display:flex;align-items:center;gap:8px;padding:0 10px 0 13px;border-bottom:1px solid var(--jc-line-soft);background:var(--jc-panel-2)}
    .jc-console-tab{align-self:stretch;position:relative;display:flex;align-items:center;padding:0 5px;color:var(--jc-text);font-weight:500;font-size:12px}
    .jc-console-tab::after{content:"";position:absolute;left:4px;right:4px;bottom:0;height:2px;background:var(--jc-blue-hi);border-radius:2px 2px 0 0}
    .jc-filter{display:flex;align-items:center;gap:5px;height:25px;width:min(255px,28vw);border:1px solid var(--jc-line);border-radius:5px;background:var(--jc-field-bg);padding:0 7px;color:var(--jc-subtle)}
    .jc-filter:focus-within{border-color:var(--jc-blue);box-shadow:0 0 0 1px var(--jc-focus-soft)}
    .jc-filter input{flex:1;min-width:0;border:0;outline:none;background:transparent;color:var(--jc-text);font-size:12px}
    .jc-filter input::placeholder{color:var(--jc-subtle)}
    .jc-levels{display:flex;align-items:center;border:1px solid var(--jc-line);border-radius:5px;overflow:hidden;height:25px;flex:none}
    .jc-levels button{border:0;border-right:1px solid var(--jc-line);background:transparent;color:var(--jc-text-2);height:23px;padding:0 7px;font-size:10.5px;font-weight:600;letter-spacing:.02em;cursor:pointer}
    .jc-levels button:last-child{border-right:0}
    .jc-levels button:hover{color:var(--jc-text);background:var(--jc-hover)}
    .jc-levels button.jc-on{background:var(--jc-selected);color:var(--jc-text)}
    .jc-follow{display:inline-flex;align-items:center;gap:5px;height:25px;padding:0 8px;border:1px solid var(--jc-line);border-radius:5px;background:transparent;color:var(--jc-text-2);font-size:11px;cursor:pointer;white-space:nowrap}
    .jc-follow:hover{color:var(--jc-text);background:var(--jc-hover)}
    .jc-follow.jc-on{border-color:var(--jc-blue);color:var(--jc-accent-text);background:var(--jc-selected)}
    .jc-follow i{width:6px;height:6px;border-radius:50%;background:currentColor;display:block}
    .jc-console-wrap{flex:1;min-height:0;position:relative;overflow:hidden;background:var(--jc-console)}
    .jc-console{position:absolute;inset:0;overflow:auto;padding:6px 12px 22px 13px;font-family:var(--jc-mono);font-size:12px;line-height:1.57;letter-spacing:.005em;color:var(--jc-console-text);outline:none;scroll-behavior:auto}
    .jc-console::-webkit-scrollbar,.jc-tree::-webkit-scrollbar{width:10px;height:10px}
    .jc-console::-webkit-scrollbar-track,.jc-tree::-webkit-scrollbar-track{background:transparent}
    .jc-console::-webkit-scrollbar-thumb,.jc-tree::-webkit-scrollbar-thumb{background:color-mix(in srgb, var(--jc-text) 24%, transparent);border:2px solid transparent;background-clip:padding-box;border-radius:6px}
    .jc-console::-webkit-scrollbar-thumb:hover,.jc-tree::-webkit-scrollbar-thumb:hover{background:color-mix(in srgb, var(--jc-text) 38%, transparent);border:2px solid transparent;background-clip:padding-box}
    .jc-logline{min-height:18px;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;tab-size:4;padding:0 2px}
    .jc-logline:hover{background:color-mix(in srgb, var(--jc-text) 4%, transparent)}
    .jc-logline[data-level="meta"]{color:var(--jc-subtle)}
    .jc-logline[data-level="error"]{color:var(--jc-red-text)}
    .jc-logline[data-level="warn"]{color:var(--jc-amber-text)}
    .jc-logline[data-level="success"]{color:var(--jc-green-text)}
    .jc-logline[data-level="debug"]{color:var(--jc-text-2)}
    .jc-console-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;gap:9px;color:var(--jc-subtle);font:12px var(--jc-ui);text-align:center;pointer-events:none}
    .jc-console-empty strong{font-size:13px;font-weight:500;color:var(--jc-text-2)}
    .jc-empty-mark{width:38px;height:38px;border-radius:10px;display:flex;align-items:center;justify-content:center;border:1px solid var(--jc-line);background:var(--jc-panel-2);color:var(--jc-accent-text)}
    .jc-modal-backdrop{position:absolute;inset:0;z-index:200;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.55);backdrop-filter:blur(2px);padding:22px}
    .jc-modal{width:min(500px,100%);max-height:100%;display:flex;flex-direction:column;background:var(--jc-panel-2);border:1px solid var(--jc-border-strong);border-radius:10px;box-shadow:0 24px 65px rgba(0,0,0,.5)}
    .jc-modal-head{display:flex;align-items:center;padding:15px 16px 11px;gap:8px}
    .jc-modal-head h3{margin:0;font-size:14px;font-weight:600;color:var(--jc-text)}
    .jc-modal-body{padding:4px 16px 12px;overflow:auto}
    .jc-field-label{display:block;color:var(--jc-text-2);font-size:12px;margin:9px 0 5px}
    .jc-input{width:100%;height:32px;border:1px solid var(--jc-line);border-radius:5px;background:var(--jc-field-bg);color:var(--jc-text);outline:none;padding:0 9px;font-size:13px}
    .jc-input:focus{border-color:var(--jc-blue);box-shadow:0 0 0 1px var(--jc-focus-soft)}
    .jc-checklist{margin-top:5px;border:1px solid var(--jc-line);border-radius:6px;background:var(--jc-field-bg);max-height:295px;overflow:auto;padding:4px 0}
    .jc-check{display:flex;align-items:center;gap:8px;padding:6px 10px;font-size:12px;color:var(--jc-text);cursor:pointer;user-select:none}
    .jc-check:hover{background:var(--jc-hover)}
    .jc-check input{accent-color:var(--jc-blue);width:14px;height:14px;margin:0;flex:none}
    .jc-check .jc-port{margin-left:auto;color:var(--jc-text-2)}
    .jc-modal-foot{display:flex;align-items:center;gap:8px;padding:10px 16px 15px;border-top:1px solid var(--jc-line);margin-top:4px}
    .jc-btn{height:29px;padding:0 13px;border:1px solid var(--jc-line);border-radius:5px;background:var(--jc-hover);color:var(--jc-text);cursor:pointer;font-size:12px}
    .jc-btn:hover:not(:disabled){background:var(--jc-active)}
    .jc-btn.jc-primary{border-color:var(--jc-blue);background:var(--jc-blue);color:var(--jc-on-accent)}
    .jc-btn.jc-primary:hover:not(:disabled){filter:brightness(1.08)}
    .jc-btn.jc-danger{border-color:transparent;background:transparent;color:var(--jc-red-text);padding-left:2px}
    .jc-btn.jc-danger:hover:not(:disabled){background:var(--jc-red-soft)}
    .jc-btn:disabled{opacity:.38;cursor:default}
    .jc-loading{padding:24px 17px;color:var(--jc-subtle);font-size:12px;display:flex;align-items:center;gap:9px}
    .jc-spinner{width:12px;height:12px;border:1.5px solid var(--jc-blue);border-top-color:transparent;border-radius:50%;animation:jc-spin .8s linear infinite;display:inline-block}
    .jc-srow.jc-dragging,.jc-grow.jc-dragging{opacity:.36}
    .jc-grow.jc-drop-group{background:color-mix(in srgb, var(--jc-green) 18%, var(--jc-panel));box-shadow:inset 0 0 0 1px var(--jc-green);border-radius:5px}
    .jc-grow.jc-drop-group .jc-ganame{color:var(--jc-text)}
    .jc-grow.jc-drop-before::after,.jc-grow.jc-drop-after::after{content:"";position:absolute;left:22px;right:8px;top:-1px;height:2px;border-radius:99px;background:var(--jc-blue);box-shadow:0 0 6px color-mix(in srgb, var(--jc-blue) 45%, transparent);z-index:4;pointer-events:none}
    .jc-grow.jc-drop-after::after{top:auto;bottom:-1px}
    .jc-srow.jc-drop-before::after,.jc-srow.jc-drop-after::after{content:"";position:absolute;left:42px;right:8px;top:-1px;height:2px;border-radius:99px;background:var(--jc-blue);box-shadow:0 0 6px color-mix(in srgb, var(--jc-blue) 45%, transparent);z-index:4;pointer-events:none}
    .jc-srow.jc-drop-after::after{top:auto;bottom:-1px}
    .jc-group-empty{height:26px;display:flex;align-items:center;padding:0 12px 0 63px;color:var(--jc-subtle);font-size:11px;white-space:nowrap;pointer-events:none;font-style:italic}
    .jc-debug-chip{display:inline-flex;align-items:center;gap:4px;height:20px;padding:0 7px;border-radius:5px;background:var(--jc-purple-soft);border:1px solid color-mix(in srgb, var(--jc-purple) 38%, transparent);color:var(--jc-purple-text);font-family:var(--jc-mono);font-size:10.5px;white-space:nowrap;flex:none}
    .jc-debug-chip .jc-icon{color:var(--jc-purple-text)}
    .jc-menu{position:absolute;z-index:260;min-width:232px;max-width:295px;padding:5px;background:var(--jc-panel-2);border:1px solid var(--jc-border-strong);border-radius:7px;box-shadow:0 14px 36px rgba(0,0,0,.52),0 2px 6px rgba(0,0,0,.3);font-size:12px;color:var(--jc-text);outline:none}
    .jc-menu-head{display:flex;align-items:center;gap:7px;padding:5px 9px 7px;margin-bottom:4px;border-bottom:1px solid var(--jc-line);color:var(--jc-text-2);font-size:11px;white-space:nowrap;overflow:hidden}
    .jc-menu-head b{color:var(--jc-text);font-weight:500;overflow:hidden;text-overflow:ellipsis}
    .jc-menu-head .jc-muted{margin-left:auto;color:var(--jc-subtle)}
    .jc-menu-item{display:flex;align-items:center;gap:9px;width:100%;height:30px;border:0;border-radius:4px;background:transparent;color:var(--jc-text);padding:0 9px;cursor:pointer;text-align:left;white-space:nowrap;font-size:12px}
    .jc-menu-item:hover:not(:disabled),.jc-menu-item:focus-visible{background:var(--jc-selected);color:var(--jc-text);outline:none}
    .jc-menu-item:disabled{opacity:.32;cursor:default}
    .jc-menu-ico{width:16px;height:16px;display:inline-flex;align-items:center;justify-content:center;color:var(--jc-text-2);flex:none}
    .jc-menu-item.jc-run .jc-menu-ico{color:var(--jc-green-text)}
    .jc-menu-item.jc-stop .jc-menu-ico{color:var(--jc-red-text)}
    .jc-menu-item.jc-debug .jc-menu-ico{color:var(--jc-purple-text)}
    .jc-menu-key{margin-left:auto;color:var(--jc-subtle);font-size:10px;padding-left:18px}
    .jc-menu-item:hover .jc-menu-key{color:var(--jc-text-2)}
    .jc-menu-sep{height:1px;background:var(--jc-line);margin:4px 3px}
    @media (max-width:900px){
      .jc-side{width:240px}
      .jc-service-title b{max-width:175px}
      .jc-meta{display:none}
      .jc-filter{width:160px}
      .jc-console-tab{display:none}
    }
    @media (max-width:650px){
      .jc-side{width:215px;min-width:215px}
      .jc-levels{display:none}
      .jc-filter{width:120px}
    }
    `

    function Icon({ name, size = 15 }) {
      return h(
        'svg',
        {
          className: 'jc-icon',
          viewBox: '0 0 24 24',
          width: size,
          height: size,
          'aria-hidden': 'true',
          focusable: 'false',
        },
        h('path', { d: ICONS[name] || '', fill: 'currentColor' }),
      )
    }

    function ServiceIcon({ status }) {
      const isProblem = status === 'failed' || status === 'blocked'
      const isBusy = status === 'starting' || status === 'building' || status === 'queued'
      const isRunning = status === 'running'
      const palette = isProblem
        ? { fill: 'var(--jc-ico-error-fill)', stroke: 'var(--jc-ico-error-stroke)', leaf: 'var(--jc-ico-error-ink)', vein: 'var(--jc-ico-error-fill)' }
        : isBusy
          ? { fill: 'var(--jc-ico-busy-fill)', stroke: 'var(--jc-ico-busy-stroke)', leaf: 'var(--jc-ico-busy-ink)', vein: 'var(--jc-ico-busy-fill)' }
          : isRunning
            ? { fill: 'var(--jc-ico-run-fill)', stroke: 'var(--jc-ico-run-stroke)', leaf: 'var(--jc-ico-run-leaf)', vein: 'var(--jc-ico-run-vein)' }
            : { fill: 'var(--jc-ico-stop-fill)', stroke: 'var(--jc-ico-stop-stroke)', leaf: 'var(--jc-ico-stop-leaf)', vein: 'var(--jc-ico-stop-vein)' }
      const children = [
        h('circle', {
          key: 'disc',
          cx: 10,
          cy: 10,
          r: 8.2,
          fill: palette.fill,
          stroke: palette.stroke,
          strokeWidth: 1.1,
        }),
      ]
      if (isProblem) {
        children.push(
          h('path', {
            key: 'exclamation',
            d: 'M10 5.75v5.35',
            stroke: palette.leaf,
            strokeWidth: 1.85,
            strokeLinecap: 'round',
            fill: 'none',
          }),
        )
        children.push(h('circle', { key: 'dot', cx: 10, cy: 14.15, r: 1.15, fill: palette.leaf }))
      } else {
        children.push(
          h('path', {
            key: 'leaf',
            d: 'M6.1 13.8C5.95 10.25 8.55 6.75 13.95 6.65C14.1 10.7 11.25 13.75 6.1 13.8Z',
            fill: palette.leaf,
          }),
        )
        children.push(
          h('path', {
            key: 'vein',
            d: 'M7.15 12.8C8.55 10.75 10.35 9.15 12.7 7.85',
            fill: 'none',
            stroke: palette.vein,
            strokeWidth: 1.0,
            strokeLinecap: 'round',
          }),
        )
      }
      return h(
        'svg',
        {
          className: 'jc-icon jc-status-icon',
          viewBox: '0 0 20 20',
          width: 19,
          height: 19,
          'aria-hidden': 'true',
          focusable: 'false',
        },
        children,
      )
    }

    function SpringMark({ size = 19 }) {
      return h(
        'svg',
        {
          className: 'jc-icon jc-spring-mark',
          viewBox: '0 0 20 20',
          width: size,
          height: size,
          'aria-hidden': 'true',
          focusable: 'false',
        },
        [
          h('path', {
            key: 'leaf',
            d: 'M3.7 14.6C3.85 9.05 8.05 4.35 16.1 4.15c.55 6.55-3.6 11.05-12.4 10.45z',
            fill: '#58b979',
          }),
          h('path', {
            key: 'vein',
            d: 'M4.05 15.25C6.75 11.1 10.4 8.1 15.05 6.0',
            fill: 'none',
            stroke: '#1e1f22',
            strokeWidth: 1.2,
            strokeLinecap: 'round',
          }),
          h('path', {
            key: 'shine',
            d: 'M7.65 8.8C9.15 6.85 11.1 5.5 13.55 4.95',
            fill: 'none',
            stroke: '#afedc0',
            strokeWidth: 0.75,
            strokeLinecap: 'round',
            opacity: 0.8,
          }),
        ],
      )
    }

    function IconButton({ icon, label, onClick, disabled = false, className = '' }) {
      return h(
        'button',
        {
          type: 'button',
          className: `jc-ib ${className}`.trim(),
          title: label,
          'aria-label': label,
          disabled,
          draggable: false,
          onClick,
          onDragStart: (event) => event.stopPropagation(),
        },
        h(Icon, { name: icon, size: 17 }),
      )
    }

    function StatusPill({ status }) {
      return h(
        'span',
        { className: 'jc-pill', 'data-status': status, title: STATUS_TEXT[status] || status },
        h('i'),
        STATUS_TEXT[status] || status,
      )
    }

    function fmtDuration(ms) {
      if (!Number.isFinite(ms) || ms <= 0) return ''
      const total = Math.max(0, Math.round(ms / 1000))
      if (total < 60) return `${total} 秒`
      return `${Math.floor(total / 60)} 分 ${total % 60} 秒`
    }

    function levelOf(line) {
      const s = String(line)
      if (/^\[java-console\]/.test(s)) return 'meta'
      if (/\[level:(?:ERROR|FATAL)\]|\bERROR\b|BUILD FAILURE|Application run failed|NoClassDefFoundError|ClassNotFoundException|Caused by:/.test(s)) return 'error'
      if (/\[level:WARN\]|\bWARN\b|\bWarning\b/.test(s)) return 'warn'
      if (/Started .+ in .+ seconds|启动成功|已就绪，服务运行中/.test(s)) return 'success'
      if (/\[level:DEBUG\]|\bDEBUG\b/.test(s)) return 'debug'
      return 'info'
    }

    function storeKey(workspace) {
      return `${STORE_PREFIX}${workspace}`
    }

    function cloneGroups(groups) {
      return (Array.isArray(groups) ? groups : []).map((group) => ({
        ...group,
        serviceIds: Array.isArray(group.serviceIds) ? [...group.serviceIds] : [],
      }))
    }

    function readLegacyGroups(workspace) {
      try {
        const raw = window.localStorage.getItem(storeKey(workspace))
        if (!raw) return null
        const parsed = JSON.parse(raw)
        return Array.isArray(parsed) && parsed.length > 0 ? parsed : null
      } catch {
        return null
      }
    }

    // The first trial stored groups in localStorage and allowed overlap. Convert
    // that legacy data to exclusive folders, giving later custom folders priority.
    function migrateLegacyGroups(legacy, services) {
      const known = new Set(services.map((s) => s.id))
      const groups = legacy
        .filter((g) => g && typeof g.name === 'string')
        .map((g) => ({
          id: String(g.id || `g-${Math.random().toString(36).slice(2, 8)}`),
          name: g.name.trim(),
          serviceIds: Array.from(new Set((Array.isArray(g.serviceIds) ? g.serviceIds : []).filter((id) => known.has(id)))),
        }))
        .filter((g) => g.name !== '')
      const claimed = new Set()
      for (let index = groups.length - 1; index >= 0; index -= 1) {
        groups[index].serviceIds = groups[index].serviceIds.filter((id) => !claimed.has(id))
        for (const id of groups[index].serviceIds) claimed.add(id)
      }
      return groups
    }

    let runtimeContext = null

    function clientService(ctx, name) {
      if (!ctx) return undefined
      try {
        const viaGet = typeof ctx.get === 'function' ? ctx.get(name) : undefined
        return viaGet ?? ctx[name]
      } catch {
        return undefined
      }
    }

    function buildLogForkPrompt(service, projectName, snippet) {
      const lines = [
        '我在 SpringDock 里选中了下面这段服务日志，请帮我检索问题原因并修复问题。',
        '',
        `服务：${service.name}${service.mainClass ? `（${service.mainClass}）` : ''}`,
        `模块：${service.moduleDirRel || service.moduleDir || ''}`,
        `端口：${service.port}`,
        `当前状态：${STATUS_TEXT[service.status] || service.status || '未知'}`,
        `工程：${projectName || ''}`,
        '',
        '选中日志：',
        '```text',
        snippet,
        '```',
        '',
        '请结合当前 DSH 会话上下文和项目源码定位根因；先说明判断依据，再直接修复你确认的问题并做必要验证。若信息不足，请明确说明还需要检查什么。',
      ]
      return lines.join('\n')
    }

    function JavaConsoleView(props) {
      const sessionId = props.sessionId
      const [data, setData] = useState(null)
      const [selectedId, setSelectedId] = useState(null)
      const [loadError, setLoadError] = useState('')
      const [actionError, setActionError] = useState('')
      const [pending, setPending] = useState({})
      const [tick, setTick] = useState(0)
      const [query, setQuery] = useState('')
      const [level, setLevel] = useState('ALL')
      const [follow, setFollow] = useState(true)
      const [rootOpen, setRootOpen] = useState(true)
      const [collapsed, setCollapsed] = useState({})
      const [groups, setGroups] = useState(null)
      const [dialog, setDialog] = useState(null)
      const [toolDialog, setToolDialog] = useState(null)
      const [deleteTarget, setDeleteTarget] = useState(null)
      const [logSelection, setLogSelection] = useState(null)
      const [forking, setForking] = useState(false)
      const [dragState, setDragState] = useState(null)
      const [dropHint, setDropHint] = useState(null)
      const [menu, setMenu] = useState(null)
      const loadedWsRef = useRef('')
      const consoleRef = useRef(null)
      const rootRef = useRef(null)
      const dragRef = useRef(null)

      useEffect(() => {
        setSelectedId(null)
        setData(null)
        setLoadError('')
        setActionError('')
        setGroups(null)
        setDialog(null)
        setToolDialog(null)
        setDeleteTarget(null)
        setLogSelection(null)
        setForking(false)
        setDragState(null)
        setDropHint(null)
        setMenu(null)
        dragRef.current = null
        loadedWsRef.current = ''
      }, [sessionId])

      useEffect(() => {
        if (!sessionId) return undefined
        let cancelled = false
        let inFlight = false
        const load = async () => {
          if (inFlight) return
          inFlight = true
          try {
            const params = new URLSearchParams({ session: sessionId })
            if (selectedId) params.set('selected', selectedId)
            const res = await fetch(`${API}/state?${params.toString()}`, { cache: 'no-store' })
            const json = await res.json()
            if (cancelled) return
            if (!res.ok || json.ok === false) throw new Error(json.error || `状态请求失败（${res.status}）`)
            setData(json)
            setLoadError('')
            setSelectedId((current) => (current === json.selectedId ? current : json.selectedId))
          } catch (error) {
            if (!cancelled) setLoadError(error instanceof Error ? error.message : String(error))
          } finally {
            inFlight = false
          }
        }
        void load()
        const timer = setInterval(load, 850)
        return () => {
          cancelled = true
          clearInterval(timer)
        }
      }, [sessionId, selectedId, tick])

      useEffect(() => {
        const workspace = data && data.workspace
        if (!workspace || loadedWsRef.current === workspace) return
        loadedWsRef.current = workspace
        setCollapsed({})
        setDragState(null)
        setDropHint(null)
        setMenu(null)
        dragRef.current = null
        const serverGroups = cloneGroups(data.groups)
        setGroups(serverGroups)

        const legacy = readLegacyGroups(workspace)
        if (legacy && data.groupsPersisted !== true) {
          const migrated = migrateLegacyGroups(legacy, data.services || [])
          if (migrated.length > 0) {
            setGroups(migrated)
            void persistGroups(migrated, { legacyKey: storeKey(workspace) })
            return
          }
        }
        if (legacy) {
          try {
            window.localStorage.removeItem(storeKey(workspace))
          } catch {
            /* localStorage is only the legacy migration source now. */
          }
        }
      }, [data && data.workspace])

      const services = (data && data.services) || []
      const serviceMap = useMemo(() => new Map(services.map((service) => [service.id, service])), [services])
      const selected = serviceMap.get(selectedId) || services.find((service) => service.id === (data && data.selectedId)) || services[0]
      const logs = data ? data.logs || [] : []

      const filteredLogs = useMemo(() => {
        const q = query.trim().toLowerCase()
        const out = []
        for (const line of logs) {
          const lv = levelOf(line)
          if (level === 'INFO' && !(lv === 'info' || lv === 'success' || lv === 'debug')) continue
          if (level === 'WARN' && lv !== 'warn') continue
          if (level === 'ERROR' && lv !== 'error') continue
          if (q && !String(line).toLowerCase().includes(q)) continue
          out.push(line)
        }
        return out.slice(-2500)
      }, [logs, level, query])

      useEffect(() => {
        if (!follow || !consoleRef.current) return
        const node = consoleRef.current
        node.scrollTop = node.scrollHeight
      }, [logs, follow, selectedId, level, query])

      async function sendAction(action, id) {
        setPending((prev) => ({ ...prev, [id]: true }))
        try {
          const res = await fetch(`${API}/action`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ sessionId, action, serviceId: id }),
          })
          const json = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }))
          if (!res.ok || json.ok === false) {
            setActionError(json.error || `操作失败（HTTP ${res.status}）`)
          } else {
            setActionError('')
          }
        } catch (error) {
          setActionError(error instanceof Error ? error.message : String(error))
        } finally {
          setPending((prev) => {
            const next = { ...prev }
            delete next[id]
            return next
          })
          setTick((value) => value + 1)
        }
      }

      async function refreshScan() {
        setPending((prev) => ({ ...prev, __scan: true }))
        setActionError('')
        try {
          const res = await fetch(`${API}/action`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ sessionId, action: 'refresh', serviceId: selectedId || '' }),
          })
          const json = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }))
          if (!res.ok || json.ok === false) setActionError(json.error || '重新扫描失败')
        } catch (error) {
          setActionError(error instanceof Error ? error.message : String(error))
        } finally {
          setPending((prev) => {
            const next = { ...prev }
            delete next.__scan
            return next
          })
          setTick((value) => value + 1)
        }
      }

      function openToolchainDialog() {
        const tc = (data && data.toolchain) || {}
        const saved = (data && data.toolchainSettings) || { jdk: 'auto', maven: 'auto' }
        const jdkKnown = (tc.javaOptions || []).some((option) => option.home === saved.jdk)
        const mavenKnown = (tc.mavenOptions || []).includes(saved.maven)
        setToolDialog({
          jdk: saved.jdk === 'auto' || jdkKnown ? saved.jdk : '__custom__',
          maven: saved.maven === 'auto' || mavenKnown ? saved.maven : '__custom__',
          jdkCustom: saved.jdk === 'auto' || jdkKnown ? '' : saved.jdk,
          mavenCustom: saved.maven === 'auto' || mavenKnown ? '' : saved.maven,
          saving: false,
          error: '',
        })
      }

      async function saveToolchainDialog() {
        if (!toolDialog || toolDialog.saving) return
        const jdk = toolDialog.jdk === '__custom__' ? toolDialog.jdkCustom.trim() : toolDialog.jdk
        const maven = toolDialog.maven === '__custom__' ? toolDialog.mavenCustom.trim() : toolDialog.maven
        if (!jdk) {
          setToolDialog((prev) => (prev ? { ...prev, error: '请输入 JDK 目录路径，或选择“自动检测”。' } : prev))
          return
        }
        if (!maven) {
          setToolDialog((prev) => (prev ? { ...prev, error: '请输入 Maven 可执行文件路径，或选择“自动检测”。' } : prev))
          return
        }
        setToolDialog((prev) => (prev ? { ...prev, saving: true, error: '' } : prev))
        try {
          const res = await fetch(`${API}/action`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ sessionId, action: 'settings.save', serviceId: selectedId || '', settings: { jdk, maven } }),
          })
          const json = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }))
          if (!res.ok || json.ok === false) throw new Error(json.error || '保存工具链设置失败')
          setToolDialog(null)
          setActionError('')
          setTick((value) => value + 1)
        } catch (error) {
          setToolDialog((prev) =>
            prev ? { ...prev, saving: false, error: error instanceof Error ? error.message : String(error) } : prev,
          )
        }
      }

      function captureLogSelection(event) {
        const selection = typeof window.getSelection === 'function' ? window.getSelection() : null
        const text = selection ? String(selection.toString() || '').trim() : ''
        if (!text) {
          setLogSelection(null)
          return
        }
        const anchor = selection.anchorNode
        if (!anchor || !consoleRef.current || !consoleRef.current.contains(anchor)) return
        const rect = rootRef.current ? rootRef.current.getBoundingClientRect() : { left: 0, top: 0, width: 800, height: 500 }
        const left = Math.max(8, Math.min((rect.width || 800) - 205, (event.clientX || 0) - (rect.left || 0) + 8))
        const top = Math.max(8, Math.min((rect.height || 500) - 40, (event.clientY || 0) - (rect.top || 0) + 12))
        const clipped = text.length > 16000 ? `${text.slice(0, 16000)}\n…（选区过长，已截断）` : text
        setLogSelection({ text: clipped, left, top })
      }

      async function forkFromSelection() {
        if (!logSelection || !selected || forking) return
        setForking(true)
        setActionError('')
        try {
          const sessions = clientService(runtimeContext, 'sessions')
          const uiWorkspace = clientService(runtimeContext, 'uiWorkspace')
          if (!sessions) throw new Error('DSH 会话服务不可用，无法创建分叉会话')
          let childId
          if (uiWorkspace && typeof uiWorkspace.forkSession === 'function') {
            childId = await uiWorkspace.forkSession(sessionId)
          } else if (typeof sessions.fork === 'function') {
            childId = await sessions.fork({ sessionId, increaseTitle: true })
          } else {
            throw new Error('当前 DSH 版本不支持会话分叉')
          }
          const prompt = buildLogForkPrompt(selected, data && data.projectName, logSelection.text)
          if (typeof sessions.using !== 'function') throw new Error('当前 DSH 版本不支持向分叉会话发送请求')
          const result = await sessions.using(childId, { source: 'controllerOperation' }, async (reference) => {
            const binding = await reference.ready
            return binding.session.prompt([{ type: 'text', text: prompt }], 'queue')
          })
          if (result && result.ok === false) {
            const problem = result.error || {}
            throw new Error(problem.message || problem.code || '向分叉会话发送排查请求失败')
          }
          setLogSelection(null)
          if (uiWorkspace && typeof uiWorkspace.openSession === 'function') {
            uiWorkspace.openSession(childId)
          } else {
            setActionError(`已创建分叉会话 ${childId}，请到左侧会话列表打开它。`)
          }
        } catch (error) {
          setActionError(error instanceof Error ? error.message : String(error))
        } finally {
          setForking(false)
        }
      }

      async function actionForGroup(action, group) {
        const candidates = group.serviceIds
          .map((id) => serviceMap.get(id))
          .filter(Boolean)
          .filter((service) => (action === 'start' ? !ACTIVE.has(service.status) : ACTIVE.has(service.status)))
        if (candidates.length === 0) return
        setPending((prev) => {
          const next = { ...prev }
          for (const service of candidates) next[service.id] = true
          return next
        })
        try {
          const results = await Promise.all(
            candidates.map(async (service) => {
              try {
                const res = await fetch(`${API}/action`, {
                  method: 'POST',
                  headers: { 'content-type': 'application/json' },
                  body: JSON.stringify({ sessionId, action, serviceId: service.id }),
                })
                const json = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }))
                return { ok: res.ok && json.ok !== false, error: json.error || '' }
              } catch (error) {
                return { ok: false, error: error instanceof Error ? error.message : String(error) }
              }
            }),
          )
          const failed = results.find((result) => !result.ok)
          if (failed) setActionError(failed.error || '分组操作未完全成功')
          else setActionError('')
        } finally {
          setPending((prev) => {
            const next = { ...prev }
            for (const service of candidates) delete next[service.id]
            return next
          })
          setTick((value) => value + 1)
        }
      }

      async function persistGroups(nextGroups, options = {}) {
        setGroups(nextGroups)
        setPending((prev) => ({ ...prev, __groups: true }))
        try {
          const res = await fetch(`${API}/action`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              sessionId,
              action: 'groups.save',
              groups: nextGroups,
              serviceId: selectedId || '',
            }),
          })
          const json = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }))
          if (!res.ok || json.ok === false) throw new Error(json.error || `HTTP ${res.status}`)
          if (options.legacyKey) {
            try {
              window.localStorage.removeItem(options.legacyKey)
            } catch {
              /* migration succeeded on disk; stale localStorage is harmless */
            }
          }
          setActionError('')
        } catch (error) {
          if (options.previous) setGroups(options.previous)
          setActionError(`保存分组失败：${error instanceof Error ? error.message : String(error)}`)
        } finally {
          setPending((prev) => {
            const next = { ...prev }
            delete next.__groups
            return next
          })
          setTick((value) => value + 1)
        }
      }

      function beginDrag(event, payload) {
        event.stopPropagation()
        dragRef.current = payload
        setDragState(payload)
        setDropHint(null)
        setMenu(null)
        if (event.dataTransfer) {
          event.dataTransfer.effectAllowed = 'move'
          try {
            event.dataTransfer.setData('text/plain', payload.label || '')
          } catch {
            /* some embedded WebViews restrict DataTransfer payload writes */
          }
        }
      }

      function endDrag() {
        dragRef.current = null
        setDragState(null)
        setDropHint(null)
      }

      function moveService(serviceId, targetGroupId, targetServiceId, place) {
        const previous = cloneGroups(groups || [])
        const next = cloneGroups(previous)
        for (const group of next) group.serviceIds = group.serviceIds.filter((id) => id !== serviceId)
        if (targetGroupId !== '__ungrouped') {
          const target = next.find((group) => group.id === targetGroupId)
          if (!target) return
          let index = target.serviceIds.length
          if (targetServiceId) {
            const found = target.serviceIds.indexOf(targetServiceId)
            if (found !== -1) index = found + (place === 'after' ? 1 : 0)
          }
          target.serviceIds.splice(index, 0, serviceId)
        }
        if (JSON.stringify(previous) === JSON.stringify(next)) return
        if (targetGroupId !== '__ungrouped') setCollapsed((prev) => ({ ...prev, [targetGroupId]: false }))
        void persistGroups(next, { previous })
      }

      function reorderGroup(sourceId, targetId, place) {
        const previous = cloneGroups(groups || [])
        const source = previous.find((group) => group.id === sourceId)
        if (!source) return
        const next = previous.filter((group) => group.id !== sourceId)
        const targetIndex = next.findIndex((group) => group.id === targetId)
        if (targetIndex === -1) return
        next.splice(targetIndex + (place === 'after' ? 1 : 0), 0, source)
        if (JSON.stringify(previous) === JSON.stringify(next)) return
        void persistGroups(next, { previous })
      }

      function groupDragOver(event, groupId, synthetic) {
        const drag = dragRef.current
        if (!drag) return
        if (drag.kind === 'service') {
          event.preventDefault()
          event.stopPropagation()
          if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
          setDropHint((prev) => (prev && prev.type === 'group' && prev.groupId === groupId ? prev : { key: `group:${groupId}`, type: 'group', groupId }))
          return
        }
        if (drag.kind === 'group' && !synthetic && drag.groupId !== groupId) {
          event.preventDefault()
          event.stopPropagation()
          const rect = event.currentTarget.getBoundingClientRect()
          const place = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
          setDropHint((prev) =>
            prev && prev.type === 'group-order' && prev.groupId === groupId && prev.place === place
              ? prev
              : { key: `group-order:${groupId}:${place}`, type: 'group-order', groupId, place },
          )
        }
      }

      function groupDragLeave(event, groupId) {
        if (event.currentTarget.contains(event.relatedTarget)) return
        setDropHint((prev) => (prev && prev.groupId === groupId ? null : prev))
      }

      function groupDrop(event, groupId, synthetic) {
        const drag = dragRef.current
        if (!drag) return
        event.preventDefault()
        event.stopPropagation()
        if (drag.kind === 'service') {
          moveService(drag.serviceId, groupId, null, null)
        } else if (drag.kind === 'group' && !synthetic && drag.groupId !== groupId) {
          const rect = event.currentTarget.getBoundingClientRect()
          const place = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
          reorderGroup(drag.groupId, groupId, place)
        }
        endDrag()
      }

      function serviceDragOver(event, groupId, serviceId) {
        const drag = dragRef.current
        if (!drag || drag.kind !== 'service' || drag.serviceId === serviceId) return
        event.preventDefault()
        event.stopPropagation()
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
        const rect = event.currentTarget.getBoundingClientRect()
        const place = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
        setDropHint((prev) =>
          prev && prev.type === 'service-order' && prev.targetServiceId === serviceId && prev.place === place
            ? prev
            : { key: `service-order:${serviceId}:${place}`, type: 'service-order', targetGroupId: groupId, targetServiceId: serviceId, place },
        )
      }

      function serviceDragLeave(event, serviceId) {
        if (event.currentTarget.contains(event.relatedTarget)) return
        setDropHint((prev) => (prev && prev.targetServiceId === serviceId ? null : prev))
      }

      function serviceDrop(event, groupId, serviceId) {
        const drag = dragRef.current
        if (!drag || drag.kind !== 'service') return
        event.preventDefault()
        event.stopPropagation()
        const rect = event.currentTarget.getBoundingClientRect()
        const place = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
        moveService(drag.serviceId, groupId, serviceId, place)
        endDrag()
      }

      function openMenuAt(event, payload) {
        event.preventDefault()
        event.stopPropagation()
        const rootEl = rootRef.current
        if (!rootEl) return
        const rect = rootEl.getBoundingClientRect()
        const menuWidth = 250
        const menuHeight = payload.kind === 'service' ? 230 : 228
        let x = event.clientX - rect.left
        let y = event.clientY - rect.top
        if (x + menuWidth > rect.width - 4) x = rect.width - menuWidth - 4
        if (y + menuHeight > rect.height - 4) y = rect.height - menuHeight - 4
        setMenu({ ...payload, x: Math.max(4, x), y: Math.max(4, y) })
      }

      useEffect(() => {
        if (!menu) return undefined
        const closeOnOutside = (event) => {
          const target = event.target
          if (target && typeof target.closest === 'function' && target.closest('.jc-menu')) return
          setMenu(null)
        }
        const closeOnKey = (event) => {
          if (event.key === 'Escape') setMenu(null)
        }
        document.addEventListener('mousedown', closeOnOutside, true)
        document.addEventListener('keydown', closeOnKey, true)
        return () => {
          document.removeEventListener('mousedown', closeOnOutside, true)
          document.removeEventListener('keydown', closeOnKey, true)
        }
      }, [menu])

      function selectService(id) {
        if (id === selectedId) return
        setSelectedId(id)
        setData((prev) => (prev ? { ...prev, selectedId: id, logs: [] } : prev))
        setActionError('')
      }

      function toggleCollapsed(id) {
        setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }))
      }

      function openCreateGroup() {
        setMenu(null)
        setDeleteTarget(null)
        setDialog({ mode: 'create', name: '', ids: [] })
      }

      function openEditGroup(group) {
        setMenu(null)
        setDeleteTarget(null)
        setDialog({ mode: 'edit', id: group.id, name: group.name, ids: [...group.serviceIds] })
      }

      function saveGroup() {
        if (!dialog) return
        const name = dialog.name.trim().replace(/\s+/g, ' ')
        if (!name) return
        const previous = cloneGroups(groups || [])
        const chosen = new Set(dialog.ids)
        const next = previous.map((group) => ({
          ...group,
          serviceIds: group.id === dialog.id ? [] : group.serviceIds.filter((id) => !chosen.has(id)),
        }))
        if (dialog.mode === 'edit') {
          for (const group of next) {
            if (group.id === dialog.id) {
              group.name = name
              group.serviceIds = [...chosen]
            }
          }
        } else {
          next.push({ id: `g-${Date.now().toString(36)}`, name, serviceIds: [...chosen] })
        }
        setDialog(null)
        void persistGroups(next, { previous })
      }

      function requestDeleteGroup(group) {
        if (!group) return
        setMenu(null)
        setDialog(null)
        setDeleteTarget({ id: group.id, name: group.name, count: Array.isArray(group.serviceIds) ? group.serviceIds.length : 0 })
      }

      function deleteGroup() {
        if (!dialog || dialog.mode !== 'edit') return
        const actual = (groups || []).find((group) => group.id === dialog.id)
        requestDeleteGroup(actual || { id: dialog.id, name: dialog.name, serviceIds: dialog.ids || [] })
      }

      function confirmDeleteGroup() {
        if (!deleteTarget) return
        const previous = cloneGroups(groups || [])
        const next = previous.filter((group) => group.id !== deleteTarget.id)
        setDeleteTarget(null)
        if (next.length === previous.length) return
        void persistGroups(next, { previous })
      }

      const list = groups !== null ? groups : data && Array.isArray(data.groups) ? data.groups : []
      const assigned = new Set(list.flatMap((group) => group.serviceIds))
      const ungrouped = services.filter((service) => !assigned.has(service.id))
      const selectedPending = selected ? pending[selected.id] === true : false
      const selectedActive = selected ? ACTIVE.has(selected.status) : false
      const selectedProblem = selected && (selected.status === 'failed' || selected.status === 'blocked')
      const elapsedMs = selected && selected.startedAt ? (selected.endedAt || (selected.status === 'running' ? Date.now() : selected.readyAt || Date.now())) - selected.startedAt : 0
      const totalRunning = services.filter((service) => service.status === 'running').length
      const showError = actionError || (selected && selectedProblem ? selected.error : '')

      function serviceRow(service, groupId) {
        const selectedRow = selected && service.id === selected.id
        const isBusy = ['starting', 'building', 'queued'].includes(service.status)
        const isDragging = dragState && dragState.kind === 'service' && dragState.serviceId === service.id
        const dropClass =
          dropHint && dropHint.type === 'service-order' && dropHint.targetServiceId === service.id
            ? dropHint.place === 'before'
              ? ' jc-drop-before'
              : ' jc-drop-after'
            : ''
        return h(
          'div',
          {
            key: service.id,
            className: `jc-srow${selectedRow ? ' jc-selected' : ''}${isDragging ? ' jc-dragging' : ''}${dropClass}`,
            role: 'treeitem',
            tabIndex: 0,
            'aria-selected': selectedRow,
            draggable: true,
            title: `${service.name} · ${service.mainClass}\n端口 ${service.port}${service.profile ? ` · ${service.profile}` : ''}\n点击查看日志 · 按住拖动可移到其他分组或排序 · 右键运行 / 调试 / 停止`,
            onClick: () => selectService(service.id),
            onContextMenu: (event) => {
              if (!selectedRow) selectService(service.id)
              openMenuAt(event, { kind: 'service', id: service.id })
            },
            onDragStart: (event) => beginDrag(event, { kind: 'service', serviceId: service.id, fromGroupId: groupId, label: service.name }),
            onDragEnd: endDrag,
            onDragOver: (event) => serviceDragOver(event, groupId, service.id),
            onDragLeave: (event) => serviceDragLeave(event, service.id),
            onDrop: (event) => serviceDrop(event, groupId, service.id),
            onKeyDown: (event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                selectService(service.id)
              }
            },
          },
          h(
            'span',
            { className: `jc-sglyph${isBusy ? ' jc-pulse' : ''}`, 'data-status': service.status },
            h(ServiceIcon, { status: service.status }),
          ),
          h('span', { className: 'jc-sname' }, service.name),
          service.status === 'running' ? h('span', { className: 'jc-sport' }, `:${service.port}/`) : null,
          service.debug
            ? h(
                'span',
                { className: 'jc-row-debug', title: `调试中 · 等待调试器附加到 127.0.0.1:${service.debugPort}` },
                h(Icon, { name: 'debug', size: 12 }),
              )
            : null,
        )
      }

      function groupRows(group, synthetic = false) {
        const items = group.serviceIds.map((id) => serviceMap.get(id)).filter(Boolean)
        const isCollapsed = collapsed[group.id] === true
        const groupActive = items.some((service) => ACTIVE.has(service.status))
        const groupCanStart = items.some((service) => !ACTIVE.has(service.status))
        const groupPending = items.some((service) => pending[service.id] === true)
        const groupIsDragging = dragState && dragState.kind === 'group' && dragState.groupId === group.id
        const isGroupDrop = dropHint && dropHint.type === 'group' && dropHint.groupId === group.id
        const isOrderDrop = dropHint && dropHint.type === 'group-order' && dropHint.groupId === group.id
        const groupDropClass = `${groupIsDragging ? ' jc-dragging' : ''}${isGroupDrop ? ' jc-drop-group' : ''}${
          isOrderDrop ? (dropHint.place === 'before' ? ' jc-drop-before' : ' jc-drop-after') : ''
        }`
        return h(
          React.Fragment,
          { key: group.id },
          h(
            'div',
            {
              className: `jc-row jc-grow${groupDropClass}`,
              role: 'treeitem',
              tabIndex: 0,
              'aria-expanded': !isCollapsed,
              title: synthetic ? '未分组：把模块拖到这里可移出原分组；右键批量操作' : '按住拖动可调整顺序；右键或行尾按钮可重命名、删除；双击也可编辑',
              draggable: !synthetic,
              onClick: () => toggleCollapsed(group.id),
              onDoubleClick: (event) => {
                if (synthetic) return
                event.stopPropagation()
                openEditGroup(group)
              },
              onContextMenu: (event) => openMenuAt(event, { kind: 'group', id: group.id, synthetic }),
              onDragStart: synthetic
                ? undefined
                : (event) => beginDrag(event, { kind: 'group', groupId: group.id, label: group.name }),
              onDragEnd: endDrag,
              onDragOver: (event) => groupDragOver(event, group.id, synthetic),
              onDragLeave: (event) => groupDragLeave(event, group.id),
              onDrop: (event) => groupDrop(event, group.id, synthetic),
              onKeyDown: (event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  toggleCollapsed(group.id)
                }
              },
            },
            h('span', { className: 'jc-chev' }, h(Icon, { name: isCollapsed ? 'chevr' : 'chevd', size: 16 })),
            h('span', { className: 'jc-sw' }, h(Icon, { name: 'folder', size: 16 })),
            h('span', { className: 'jc-ganame' }, group.name),
            h('span', { className: 'jc-gcount' }, String(items.length)),
            h(
              'span',
              { className: 'jc-gactions' },
              h(IconButton, {
                icon: 'play',
                label: `启动「${group.name}」中的全部服务`,
                className: 'jc-play',
                disabled: groupPending || !groupCanStart,
                onClick: (event) => {
                  event.stopPropagation()
                  void actionForGroup('start', group)
                },
              }),
              h(IconButton, {
                icon: 'stop',
                label: `停止「${group.name}」中正在运行的服务`,
                className: 'jc-stopbtn',
                disabled: groupPending || !groupActive,
                onClick: (event) => {
                  event.stopPropagation()
                  void actionForGroup('stop', group)
                },
              }),
              synthetic
                ? null
                : h(IconButton, {
                    icon: 'edit',
                    label: `重命名或编辑分组「${group.name}」`,
                    className: 'jc-editbtn',
                    onClick: (event) => {
                      event.stopPropagation()
                      openEditGroup(group)
                    },
              }),
              synthetic
                ? null
                : h(IconButton, {
                    icon: 'trash',
                    label: `删除分组「${group.name}」`,
                    className: 'jc-delbtn',
                    onClick: (event) => {
                      event.stopPropagation()
                      requestDeleteGroup(group)
                    },
                  }),
            ),
          ),
          isCollapsed
            ? null
            : items.length > 0
              ? items.map((service) => serviceRow(service, group.id))
              : h(
                  'div',
                  { className: 'jc-group-empty' },
                  synthetic ? '把模块拖到这里可移出所有分组' : '空文件夹 · 把模块拖到这里',
                ),
        )
      }

      function renderTree() {
        if (!data && !loadError) {
          return h('div', { className: 'jc-loading' }, h('span', { className: 'jc-spinner' }), '正在扫描工作区…')
        }
        if (services.length === 0) {
          return h('div', { className: 'jc-empty-side' }, '当前工作区未发现 Maven Spring Boot 模块。可确认项目目录或点击上方重新扫描。')
        }
        return h(
          React.Fragment,
          null,
          h(
            'div',
            {
              className: 'jc-row jc-root-row',
              role: 'treeitem',
              tabIndex: 0,
              'aria-expanded': rootOpen,
              onClick: () => setRootOpen((value) => !value),
              onKeyDown: (event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  setRootOpen((value) => !value)
                }
              },
            },
            h('span', { className: 'jc-chev' }, h(Icon, { name: rootOpen ? 'chevd' : 'chevr', size: 16 })),
            h('span', { className: 'jc-sw' }, h(SpringMark, { size: 19 })),
            h('span', null, 'Spring Boot'),
          ),
          rootOpen ? list.map((group) => groupRows(group)) : null,
          rootOpen && (ungrouped.length > 0 || (dragState && dragState.kind === 'service'))
            ? groupRows({ id: '__ungrouped', name: '未分组', serviceIds: ungrouped.map((service) => service.id) }, true)
            : null,
        )
      }

      function renderMain() {
        if (loadError && !data) {
          return h(
            'div',
            { className: 'jc-main-empty' },
            h('div', { className: 'jc-bigicon' }, h(Icon, { name: 'folder', size: 26 })),
            h('h2', null, '读取服务列表失败'),
            h('p', null, loadError),
            h('button', { type: 'button', className: 'jc-prompt-btn', onClick: () => setTick((v) => v + 1) }, '重试'),
          )
        }
        if (!data) {
          return h(
            'div',
            { className: 'jc-main-empty' },
            h('span', { className: 'jc-spinner' }),
            h('p', null, '正在识别 Maven Spring Boot 模块…'),
          )
        }
        if (!selected) {
          return h(
            'div',
            { className: 'jc-main-empty' },
            h('div', { className: 'jc-bigicon' }, h(Icon, { name: 'folder', size: 26 })),
            h('h2', null, data.projectName ? `在 ${data.projectName} 中没有发现启动类` : '当前工作区没有 Spring Boot 服务'),
            h('p', null, '需要是 Maven 工程，且某个模块的 src/main/java 中有 @SpringBootApplication 启动类。'),
            h(
              'button',
              {
                type: 'button',
                className: 'jc-prompt-btn',
                disabled: pending.__scan === true,
                onClick: () => void refreshScan(),
              },
              pending.__scan ? '正在扫描…' : '重新扫描',
            ),
          )
        }
        return h(
          React.Fragment,
          null,
          h(
            'div',
            { className: 'jc-main-head' },
            h(
              'div',
              { className: 'jc-actions' },
              h(IconButton, {
                icon: 'play',
                label: selectedActive ? '服务正在运行' : '启动服务',
                className: 'jc-play',
                disabled: selectedActive || selectedPending,
                onClick: () => void sendAction('start', selected.id),
              }),
              h(IconButton, {
                icon: 'stop',
                label: '停止服务',
                className: 'jc-stopbtn',
                disabled: !selectedActive || selectedPending,
                onClick: () => void sendAction('stop', selected.id),
              }),
              h(IconButton, {
                icon: 'restart',
                label: '重启服务',
                className: 'jc-restart',
                disabled: !selectedActive || selectedPending,
                onClick: () => void sendAction('restart', selected.id),
              }),
              h(IconButton, {
                icon: 'debug',
                label: selectedActive ? '请先停止服务，再以调试模式启动' : '以调试模式启动（JDWP）',
                className: 'jc-debugbtn',
                disabled: selectedActive || selectedPending,
                onClick: () => void sendAction('debug', selected.id),
              }),
              h('span', { className: 'jc-vr' }),
            ),
            h(
              'div',
              { className: 'jc-service-title' },
              h(ServiceIcon, { status: selected.status }),
              h('b', { title: selected.mainClass }, selected.name),
              h('span', { className: 'jc-port' }, `:${selected.port}/`),
              h(StatusPill, { status: selected.status }),
              selected.debug
                ? h(
                    'span',
                    { className: 'jc-debug-chip', title: `等待调试器附加：127.0.0.1:${selected.debugPort}` },
                    h(Icon, { name: 'debug', size: 12 }),
                    `JDWP :${selected.debugPort}`,
                  )
                : null,
            ),
            h('span', { className: 'jc-spacer' }),
            h(
              'div',
              { className: 'jc-meta' },
              selected.pid ? h('span', null, 'PID ', h('code', null, String(selected.pid))) : null,
              elapsedMs > 0 ? h('span', null, selected.status === 'running' ? '已运行 ' : '耗时 ', fmtDuration(elapsedMs)) : null,
            ),
          ),
          showError
            ? h(
                'div',
                { className: 'jc-errorbar', role: 'alert' },
                h(Icon, { name: 'close', size: 14 }),
                h('span', { className: 'jc-grow-x' }, h('b', null, '启动未完成：'), showError),
                h(IconButton, {
                  icon: 'close',
                  label: '关闭错误提示',
                  onClick: () => {
                    setActionError('')
                    setData((prev) =>
                      prev
                        ? {
                            ...prev,
                            services: prev.services.map((service) => (service.id === selected.id ? { ...service, error: '' } : service)),
                          }
                        : prev,
                    )
                  },
                }),
              )
            : null,
          h(
            'div',
            { className: 'jc-logbar' },
            h('span', { className: 'jc-console-tab' }, '控制台'),
            h('span', { className: 'jc-spacer' }),
            h(
              'label',
              { className: 'jc-filter' },
              h(Icon, { name: 'search', size: 14 }),
              h('input', {
                type: 'text',
                value: query,
                spellCheck: false,
                placeholder: '按关键字筛选日志…',
                'aria-label': '按关键字筛选日志',
                onChange: (event) => setQuery(event.target.value),
              }),
            ),
            h(
              'div',
              { className: 'jc-levels', role: 'group', 'aria-label': '日志级别筛选' },
              ...['ALL', 'INFO', 'WARN', 'ERROR'].map((item) =>
                h(
                  'button',
                  {
                    key: item,
                    type: 'button',
                    className: level === item ? 'jc-on' : '',
                    'aria-pressed': level === item,
                    onClick: () => setLevel(item),
                  },
                  item === 'ALL' ? '全部' : item,
                ),
              ),
            ),
            h(
              'button',
              {
                type: 'button',
                className: `jc-follow${follow ? ' jc-on' : ''}`,
                'aria-pressed': follow,
                title: follow ? '正在自动滚动到日志末尾' : '点击重新跟随日志末尾',
                onClick: () => setFollow((value) => !value),
              },
              h('i'),
              '跟随末尾',
            ),
          ),
          h(
            'div',
            { className: 'jc-console-wrap' },
            filteredLogs.length === 0
              ? h(
                  'div',
                  { className: 'jc-console-empty' },
                  h('div', { className: 'jc-empty-mark' }, h(Icon, { name: 'search', size: 19 })),
                  h('strong', null, logs.length > 0 ? '没有匹配的日志行' : selectedActive ? '等待应用输出日志…' : '暂无日志'),
                  h(
                    'span',
                    null,
                    logs.length > 0
                      ? '调整关键字或日志级别筛选。'
                      : selected.status === 'stopped'
                        ? '点击上方绿色 ▶ 启动；这里会实时出现启动日志。'
                        : selected.status === 'failed'
                          ? '查看上方错误提示，或点击 ▶ 重试。'
                          : '日志会随着构建与启动过程逐行出现。',
                  ),
                )
              : h(
                  'div',
                  {
                    className: 'jc-console',
                    ref: consoleRef,
                    role: 'log',
                    'aria-live': follow ? 'polite' : 'off',
                    'aria-label': `${selected.name} 控制台日志`,
                    onMouseUp: captureLogSelection,
                    onWheel: () => {
                      if (follow) setFollow(false)
                    },
                  },
                  filteredLogs.map((line, index) =>
                    h('div', { key: `${selected.id}-${index}`, className: 'jc-logline', 'data-level': levelOf(line) }, line === '' ? ' ' : line),
                  ),
                ),
          ),
        )
      }

      function renderToolDialog() {
        if (!toolDialog) return null
        const tc = (data && data.toolchain) || {}
        const javaOptions = Array.isArray(tc.javaOptions) ? tc.javaOptions : []
        const mavenOptions = Array.isArray(tc.mavenOptions) ? tc.mavenOptions : []
        const update = (patch) => setToolDialog((prev) => (prev ? { ...prev, ...patch } : prev))
        const jdkSelectValue = toolDialog.jdk
        const mavenSelectValue = toolDialog.maven
        const jdkOptionNodes = [
          h('option', { key: 'auto-jdk', value: 'auto' }, `自动（按项目 POM 选择${tc.javaRequired ? `：需要 JDK ${tc.javaRequired}` : ''}）`),
          ...javaOptions.map((option) =>
            h('option', { key: `jdk-${option.home}`, value: option.home, title: option.home }, `JDK ${option.major ?? '?'} · ${option.label}`),
          ),
        ]
        if (
          jdkSelectValue !== 'auto' &&
          jdkSelectValue !== '__custom__' &&
          !javaOptions.some((option) => option.home === jdkSelectValue)
        ) {
          jdkOptionNodes.push(h('option', { key: 'jdk-missing', value: jdkSelectValue }, `已保存但未检测到：${jdkSelectValue}`))
        }
        jdkOptionNodes.push(h('option', { key: 'jdk-custom', value: '__custom__' }, '自定义 JDK 路径…'))

        const mavenOptionNodes = [
          h('option', { key: 'auto-maven', value: 'auto' }, '自动检测'),
          ...mavenOptions.map((path) => h('option', { key: `maven-${path}`, value: path, title: path }, path)),
        ]
        if (
          mavenSelectValue !== 'auto' &&
          mavenSelectValue !== '__custom__' &&
          !mavenOptions.includes(mavenSelectValue)
        ) {
          mavenOptionNodes.push(h('option', { key: 'maven-missing', value: mavenSelectValue }, `已保存但未检测到：${mavenSelectValue}`))
        }
        mavenOptionNodes.push(h('option', { key: 'maven-custom', value: '__custom__' }, '自定义 Maven 路径…'))

        return h(
          'div',
          {
            className: 'jc-modal-backdrop',
            role: 'presentation',
            onMouseDown: (event) => {
              if (!toolDialog.saving && event.target === event.currentTarget) setToolDialog(null)
            },
          },
          h(
            'div',
            { className: 'jc-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'JDK 与 Maven 设置' },
            h(
              'div',
              { className: 'jc-modal-head' },
              h('h3', null, 'JDK 与 Maven 设置'),
              h('span', { className: 'jc-spacer' }),
              h(IconButton, { icon: 'close', label: '关闭', onClick: () => !toolDialog.saving && setToolDialog(null) }),
            ),
            h(
              'div',
              { className: 'jc-modal-body' },
              h(
                'div',
                { className: 'jc-settings-summary', style: { overflowWrap: 'anywhere' } },
                h('div', null, `项目要求：${tc.javaRequired ? `JDK ${tc.javaRequired}` : '未声明 Java 版本'}`),
                h('div', null, `当前生效：${tc.javaLabel ? `${tc.javaLabel}（JDK ${tc.javaMajor ?? '?'}）` : '未检测到 JDK'} · ${tc.mavenCmd ? tc.mavenCmd : '未检测到 Maven'}`),
                tc.javaRequired && tc.javaHome && !tc.javaCompatible
                  ? h('div', { style: { color: 'var(--jc-red-text)' } }, `当前 JDK 与项目要求不匹配；建议选择 JDK ${tc.javaRequired}，或在下方手动指定。`)
                  : null,
              ),
              h('label', { className: 'jc-field-label', htmlFor: 'jc-jdk-choice' }, 'JDK'),
              h('select', {
                id: 'jc-jdk-choice',
                className: 'jc-select',
                value: jdkSelectValue,
                onChange: (event) => update({ jdk: event.target.value, error: '' }),
              }, ...jdkOptionNodes),
              toolDialog.jdk === '__custom__'
                ? h('input', {
                    className: 'jc-input',
                    style: { marginTop: '6px' },
                    type: 'text',
                    spellCheck: false,
                    'aria-label': '自定义 JDK 目录',
                    placeholder: 'JDK 主目录，例如 /Library/Java/JavaVirtualMachines/temurin-8.jdk/Contents/Home',
                    value: toolDialog.jdkCustom,
                    onChange: (event) => update({ jdkCustom: event.target.value, error: '' }),
                  })
                : null,
              h('label', { className: 'jc-field-label', htmlFor: 'jc-maven-choice' }, 'Maven'),
              h('select', {
                id: 'jc-maven-choice',
                className: 'jc-select',
                value: mavenSelectValue,
                onChange: (event) => update({ maven: event.target.value, error: '' }),
              }, ...mavenOptionNodes),
              toolDialog.maven === '__custom__'
                ? h('input', {
                    className: 'jc-input',
                    style: { marginTop: '6px' },
                    type: 'text',
                    spellCheck: false,
                    'aria-label': '自定义 Maven 可执行文件',
                    placeholder: 'Maven 可执行文件路径，例如 /opt/homebrew/bin/mvn 或 ...\\bin\\mvn.cmd',
                    value: toolDialog.mavenCustom,
                    onChange: (event) => update({ mavenCustom: event.target.value, error: '' }),
                  })
                : null,
              h(
                'div',
                { className: 'jc-field-label', style: { color: 'var(--jc-subtle)', lineHeight: 1.7 } },
                '保存后从下一次启动/构建生效，不会重启正在运行的服务。选项会自动刷新；“自动”会按项目 POM 要求匹配已安装的 JDK。',
              ),
              h(
                'div',
                { className: 'jc-settings-links' },
                h('span', null, '本机缺少合适版本？前往官方下载：'),
                ...[
                  ['JDK 8', 'https://adoptium.net/temurin/releases/?version=8'],
                  ['JDK 17', 'https://adoptium.net/temurin/releases/?version=17'],
                  ['JDK 21', 'https://adoptium.net/temurin/releases/?version=21'],
                  ['Maven', 'https://maven.apache.org/download.cgi'],
                ].map(([label, href]) => h('a', { key: href, href, target: '_blank', rel: 'noreferrer' }, label)),
              ),
              toolDialog.error
                ? h('div', { className: 'jc-settings-summary', style: { color: 'var(--jc-red-text)', borderColor: 'var(--jc-red)' } }, toolDialog.error)
                : null,
            ),
            h(
              'div',
              { className: 'jc-modal-foot' },
              h('span', { className: 'jc-spacer' }),
              h('button', { type: 'button', className: 'jc-btn', disabled: toolDialog.saving, onClick: () => setToolDialog(null) }, '取消'),
              h('button', { type: 'button', className: 'jc-btn jc-primary', disabled: toolDialog.saving, onClick: saveToolchainDialog }, toolDialog.saving ? '保存中…' : '保存工具链'),
            ),
          ),
        )
      }

      function renderDeleteDialog() {
        if (!deleteTarget) return null
        return h(
          'div',
          {
            className: 'jc-modal-backdrop',
            role: 'presentation',
            onMouseDown: (event) => {
              if (event.target === event.currentTarget) setDeleteTarget(null)
            },
          },
          h(
            'div',
            { className: 'jc-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': '删除分组确认' },
            h(
              'div',
              { className: 'jc-modal-head' },
              h('h3', null, '删除文件夹？'),
              h('span', { className: 'jc-spacer' }),
              h(IconButton, { icon: 'close', label: '关闭', onClick: () => setDeleteTarget(null) }),
            ),
            h(
              'div',
              { className: 'jc-modal-body' },
              h('p', { style: { margin: '5px 0 8px', fontSize: '13px', lineHeight: 1.7 } }, '将删除文件夹「', h('b', null, deleteTarget.name), '」。'),
              h(
                'p',
                { style: { margin: '0 0 8px', color: 'var(--jc-text-2)', fontSize: '12px', lineHeight: 1.7 } },
                deleteTarget.count > 0
                  ? `里面的 ${deleteTarget.count} 个服务不会被停止或删除，会回到「未分组」。`
                  : '这是一个空文件夹。',
              ),
              h(
                'p',
                { style: { margin: 0, color: 'var(--jc-subtle)', fontSize: '12px', lineHeight: 1.7 } },
                '只删除分组结构，不会删除项目源码或日志。此操作不可撤销。',
              ),
            ),
            h(
              'div',
              { className: 'jc-modal-foot' },
              h('span', { className: 'jc-spacer' }),
              h('button', { type: 'button', className: 'jc-btn', onClick: () => setDeleteTarget(null) }, '取消'),
              h('button', { type: 'button', className: 'jc-btn jc-danger', onClick: confirmDeleteGroup }, '删除文件夹'),
            ),
          ),
        )
      }

      const modal = dialog
        ? h(
            'div',
            {
              className: 'jc-modal-backdrop',
              role: 'presentation',
              onMouseDown: (event) => {
                if (event.target === event.currentTarget) setDialog(null)
              },
            },
            h(
              'div',
              { className: 'jc-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': dialog.mode === 'edit' ? '重命名或编辑分组' : '新建分组' },
              h(
                'div',
                { className: 'jc-modal-head' },
                h('h3', null, dialog.mode === 'edit' ? '重命名 / 编辑分组' : '新建分组'),
                h('span', { className: 'jc-spacer' }),
                h(IconButton, { icon: 'close', label: '关闭', onClick: () => setDialog(null) }),
              ),
              h(
                'div',
                { className: 'jc-modal-body' },
                h('label', { className: 'jc-field-label', htmlFor: 'jc-group-name' }, '分组名称'),
                h('input', {
                  id: 'jc-group-name',
                  className: 'jc-input',
                  type: 'text',
                  autoFocus: true,
                  maxLength: 40,
                  value: dialog.name,
                  placeholder: '例如：常用模块、前端联调、核心服务',
                  onChange: (event) => setDialog((prev) => (prev ? { ...prev, name: event.target.value } : prev)),
                  onKeyDown: (event) => {
                    if (event.key === 'Enter') saveGroup()
                  },
                }),
                h('span', { className: 'jc-field-label' }, '填写名称即可创建空文件夹，之后可把模块拖进来；勾选服务会从其他分组移入，每个模块只属于一个分组。'),
                h(
                  'div',
                  { className: 'jc-checklist', role: 'group', 'aria-label': '分组内服务' },
                  services.map((service) => {
                    const checked = dialog.ids.includes(service.id)
                    return h(
                      'label',
                      { key: service.id, className: 'jc-check' },
                      h('input', {
                        type: 'checkbox',
                        checked,
                        onChange: () =>
                          setDialog((prev) => {
                            if (!prev) return prev
                            const ids = checked ? prev.ids.filter((id) => id !== service.id) : [...prev.ids, service.id]
                            return { ...prev, ids }
                          }),
                      }),
                      h(ServiceIcon, { status: service.status }),
                      h('span', null, service.name),
                      h('span', { className: 'jc-port' }, `:${service.port}`),
                    )
                  }),
                ),
              ),
              h(
                'div',
                { className: 'jc-modal-foot' },
                dialog.mode === 'edit'
                  ? h('button', { type: 'button', className: 'jc-btn jc-danger', onClick: deleteGroup }, '删除分组')
                  : null,
                h('span', { className: 'jc-spacer' }),
                h('button', { type: 'button', className: 'jc-btn', onClick: () => setDialog(null) }, '取消'),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'jc-btn jc-primary',
                    disabled: dialog.name.trim() === '',
                    onClick: saveGroup,
                  },
                  '保存分组',
                ),
              ),
            ),
          )
        : toolDialog
          ? renderToolDialog()
          : deleteTarget
            ? renderDeleteDialog()
            : null

      function menuEntry(key, icon, label, hint, action, options = {}) {
        const disabled = options.disabled === true
        return h(
          'button',
          {
            key,
            type: 'button',
            role: 'menuitem',
            className: `jc-menu-item${options.tone ? ` ${options.tone}` : ''}`,
            disabled,
            title: options.title || label,
            onClick: (event) => {
              event.stopPropagation()
              if (disabled) return
              setMenu(null)
              action()
            },
          },
          h('span', { className: 'jc-menu-ico' }, h(Icon, { name: icon, size: 15 })),
          h('span', null, label),
          hint ? h('span', { className: 'jc-menu-key' }, hint) : null,
        )
      }

      let menuNode = null
      if (menu && data) {
        if (menu.kind === 'service') {
          const service = serviceMap.get(menu.id)
          if (service) {
            const active = ACTIVE.has(service.status)
            const busy = pending[service.id] === true
            menuNode = h(
              'div',
              {
                className: 'jc-menu',
                role: 'menu',
                'aria-label': `${service.name} 操作菜单`,
                style: { left: `${menu.x}px`, top: `${menu.y}px` },
                onContextMenu: (event) => {
                  event.preventDefault()
                  event.stopPropagation()
                },
              },
              h(
                'div',
                { className: 'jc-menu-head' },
                h(ServiceIcon, { status: service.status }),
                h('b', null, service.name),
                h('span', { className: 'jc-muted' }, service.debug ? `JDWP :${service.debugPort}` : `:${service.port}`),
              ),
              h('div', { className: 'jc-menu-sep' }),
              menuEntry('run', 'play', active ? '已在运行' : '启动', 'Run', () => void sendAction('start', service.id), {
                disabled: active || busy,
                tone: 'jc-run',
              }),
              menuEntry('debug', 'debug', service.debug && active ? '调试运行中' : '调试（Debug）', service.debug && active ? `JDWP :${service.debugPort}` : 'Debug', () => void sendAction('debug', service.id), {
                disabled: active || busy,
                tone: 'jc-debug',
                title: '以 JDWP 调试模式启动；启动后头部会显示调试端口',
              }),
              menuEntry('stop', 'stop', '停止', 'Stop', () => void sendAction('stop', service.id), {
                disabled: !active || busy,
                tone: 'jc-stop',
                title: '停止服务（IDEA 的 Stop）；不会挂起线程',
              }),
              menuEntry('restart', 'restart', '重启', 'Restart', () => void sendAction('restart', service.id), {
                disabled: !active || busy,
              }),
              h('div', { className: 'jc-menu-sep' }),
              menuEntry('rescan', 'refresh', '重新扫描工作区', '', () => void refreshScan(), {
                disabled: pending.__scan === true,
              }),
            )
          }
        } else if (menu.kind === 'group') {
          let group = list.find((item) => item.id === menu.id)
          const synthetic = menu.id === '__ungrouped'
          if (!group && synthetic) {
            group = { id: '__ungrouped', name: '未分组', serviceIds: ungrouped.map((service) => service.id) }
          }
          if (group) {
            const items = group.serviceIds.map((id) => serviceMap.get(id)).filter(Boolean)
            const anyActive = items.some((service) => ACTIVE.has(service.status))
            const anyStartable = items.some((service) => !ACTIVE.has(service.status))
            const busy = items.some((service) => pending[service.id] === true)
            menuNode = h(
              'div',
              {
                className: 'jc-menu',
                role: 'menu',
                'aria-label': `${group.name} 分组操作菜单`,
                style: { left: `${menu.x}px`, top: `${menu.y}px` },
                onContextMenu: (event) => {
                  event.preventDefault()
                  event.stopPropagation()
                },
              },
              h(
                'div',
                { className: 'jc-menu-head' },
                h(Icon, { name: 'folder', size: 15 }),
                h('b', null, group.name),
                h('span', { className: 'jc-muted' }, `${items.length} 个模块`),
              ),
              h('div', { className: 'jc-menu-sep' }),
              menuEntry('group-run', 'play', '启动本组', 'Run', () => void actionForGroup('start', group), {
                disabled: busy || !anyStartable,
                tone: 'jc-run',
              }),
              menuEntry('group-stop', 'stop', '停止本组', 'Stop', () => void actionForGroup('stop', group), {
                disabled: busy || !anyActive,
                tone: 'jc-stop',
              }),
              h('div', { className: 'jc-menu-sep' }),
              synthetic
                ? null
                : menuEntry('group-edit', 'edit', '重命名 / 编辑分组…', '', () => openEditGroup(group)),
              synthetic
                ? null
                : menuEntry('group-delete', 'trash', '删除分组…', '', () => requestDeleteGroup(group), { tone: 'jc-stop' }),
              menuEntry('group-new', 'plus', '新建分组…', '', openCreateGroup),
              h('div', { className: 'jc-menu-sep' }),
              menuEntry('group-scan', 'refresh', '重新扫描工作区', '', () => void refreshScan(), {
                disabled: pending.__scan === true,
              }),
            )
          }
        }
      }

      const toolchain = data && data.toolchain ? data.toolchain : null
      const javaMismatch = Boolean(toolchain && toolchain.javaRequired && toolchain.javaHome && !toolchain.javaCompatible)
      const javaMissing = Boolean(toolchain && toolchain.javaRequired && !toolchain.javaHome)
      const jdkText = toolchain && toolchain.javaLabel
        ? `JDK · ${toolchain.javaLabel}${javaMismatch ? `（需要 JDK ${toolchain.javaRequired}）` : ''}`
        : javaMissing
          ? `JDK · 未找到（需要 JDK ${toolchain.javaRequired}）`
          : ''
      const jdkTitle = toolchain && toolchain.javaHome
        ? `${javaMismatch ? `项目要求 JDK ${toolchain.javaRequired}；` : ''}JDK: ${toolchain.javaHome}`
        : javaMissing
          ? `项目要求 JDK ${toolchain.javaRequired}，但当前未找到可用的 JDK`
          : ''

      return h(
        'div',
        { className: 'jc-root', ref: rootRef, 'data-dsh-java-console': 'true' },
        h('style', null, CSS),
        h(
          'aside',
          { className: 'jc-side', 'aria-label': 'Spring Boot 服务列表' },
          h(
            'div',
            { className: 'jc-side-head' },
            h('span', { className: 'jc-title', title: 'SpringDock — Spring Boot 服务舱' }, 'SpringDock'),
            h('span', { className: 'jc-count', title: `${services.length} 个 Spring Boot 应用` }, String(services.length)),
            h('span', { className: 'jc-spacer' }),
            h(IconButton, {
              icon: 'settings',
              label: 'JDK 与 Maven 设置',
              disabled: !data,
              onClick: openToolchainDialog,
            }),
            h(IconButton, {
              icon: 'refresh',
              label: '重新扫描工作区',
              disabled: pending.__scan === true || !data,
              onClick: () => void refreshScan(),
            }),
            h(
              'button',
              {
                type: 'button',
                className: 'jc-newbtn',
                'aria-label': '新建分组',
                title: '新建分组文件夹',
                disabled: !data || services.length === 0,
                onClick: openCreateGroup,
              },
              h(Icon, { name: 'plus', size: 15 }),
              h('span', null, '新建'),
            ),
          ),
          h('div', { className: 'jc-tree', role: 'tree', 'aria-label': 'Spring Boot 模块树' }, renderTree()),
          h(
            'div',
            { className: 'jc-side-foot', title: data ? data.projectRoot || data.workspace : '' },
            h('b', null, data && data.projectName ? data.projectName : 'Spring Boot'),
            h(
              'span',
              {
                title: jdkTitle,
                style: javaMismatch || javaMissing ? { color: 'var(--jc-red-text)' } : undefined,
              },
              jdkText,
            ),
          ),
        ),
        h('main', { className: 'jc-main' }, renderMain()),
        logSelection && !dialog && !toolDialog && !deleteTarget
          ? h(
              'button',
              {
                type: 'button',
                className: 'jc-fork-fab',
                style: { left: `${logSelection.left}px`, top: `${logSelection.top}px` },
                title: '从选中的日志新建分叉会话并发起排查',
                disabled: forking,
                onMouseDown: (event) => event.preventDefault(),
                onClick: () => void forkFromSelection(),
              },
              h(Icon, { name: 'fork', size: 14 }),
              forking ? '正在创建分叉会话…' : '用选中日志分叉排查',
            )
          : null,
        modal,
        menuNode,
      )
    }

    return {
      inject: ['slots', 'sessions'],
      apply(ctx) {
        runtimeContext = ctx
        ctx.slots.inject('conversation.view', () =>
          ctx.slots.register(
            {
              name: 'conversation.view',
              id: 'java-console',
              order: 35,
              label: () => 'SpringDock',
            },
            JavaConsoleView,
          ),
        )
      },
    }
  },
})
