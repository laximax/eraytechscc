const fs = require('fs');
const path = require('path');
const csInterface = new CSInterface();
const { exec } = require('child_process');

const VIDEO_EXTS = ['.mp4', '.mov', '.avi', '.mkv'];
const IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.gif'];
const AUDIO_EXTS = ['.wav', '.mp3', '.m4a', '.aac'];
const TEXT_EXTS = ['.txt'];
// STATE
let rootPath = localStorage.getItem('rootPath') || "C:/Eraytechscc";
let favorites = JSON.parse(localStorage.getItem('favorites')) || [];
let folderOrder = JSON.parse(localStorage.getItem('folderOrder')) || []; 
let allFiles = [];
let activeCat = 'all';
let draggedData = null; 
let ctxTarget = null; 
let globalAudio = new Audio(); // Tekil ses oynatıcı

// DOM
const sidebar = document.getElementById('sidebar');
const grid = document.getElementById('grid');
const fileCtx = document.getElementById('fileCtx');
const folderCtx = document.getElementById('folderCtx');

// INIT
document.addEventListener('DOMContentLoaded', () => {
    if (!fs.existsSync(rootPath)) try { fs.mkdirSync(rootPath, {recursive:true}); } catch(e){}
    
    loadFiles();
    setupEvents();
    
    if (fs.existsSync(rootPath)) {
        let timeout;
        fs.watch(rootPath, {recursive: true}, () => {
            clearTimeout(timeout);
            timeout = setTimeout(() => loadFiles(), 1000);
        });
    }
});

// EVENTS
function setupEvents() {
    document.getElementById('btnRefresh').onclick = loadFiles;
    document.getElementById('btnSetDir').onclick = selectRoot;
    document.getElementById('btnNewFolder').onclick = createFolder;
    document.getElementById('search').oninput = (e) => renderGrid(e.target.value);
    document.onclick = hideCtx;

    document.getElementById('f_rename').onclick = renameFile;
    document.getElementById('f_delete').onclick = deleteFile;
    document.getElementById('f_show').onclick = showInExplorer;

    document.getElementById('d_rename').onclick = renameFolder;
    document.getElementById('d_delete').onclick = deleteFolder;

    setupGridDragDrop();
}

// --- CORE LOGIC ---

function loadFiles() {
    if (!fs.existsSync(rootPath)) return;
    allFiles = scanRecursive(rootPath);
    renderSidebar();
    filterCat(activeCat);
}

function scanRecursive(dir, list=[]) {
    try {
        fs.readdirSync(dir).forEach(f => {
            const fp = path.join(dir, f);
            let st; try{ st=fs.statSync(fp); }catch(e){return;}
            if (st.isDirectory()) {
                scanRecursive(fp, list);
            } else {
                const ext = path.extname(f).toLowerCase();
                const cat = path.relative(rootPath, path.dirname(fp)).split(path.sep)[0];
                const isRoot = path.dirname(fp) === rootPath;
                
                let type = null;
                
                  // --- DESTEKLENEN TÜRLER (M4A, MOV, PRESET, FFX, TEXT) ---
                if (ext === '.mogrt') type = 'mogrt';
                if (ext === '.mogrt') type = 'mogrt';
                else if (ext === '.prfpset') type = 'preset'; // Preset desteği
                else if (ext === '.ffx') type = 'ffx';
                else if (VIDEO_EXTS.includes(ext)) type = 'video';
                else if (IMAGE_EXTS.includes(ext)) type = 'image';
                else if (AUDIO_EXTS.includes(ext)) type = 'audio'; // M4A desteği
                else if (TEXT_EXTS.includes(ext)) type = 'text';

                if (type) {
                    list.push({
                        name: path.parse(f).name,
                        path: fp.replace(/\\/g, '/'),
                        cat: isRoot ? 'root' : cat,
                        type: type,
                        date: st.mtime
                    });
                }
            }
        });
    } catch(e){}
    return list;
}

// --- SIDEBAR ---

function renderSidebar() {
    sidebar.innerHTML = '';
    
    const realFolders = fs.readdirSync(rootPath).filter(f => {
        try { return fs.statSync(path.join(rootPath, f)).isDirectory(); } catch(e){return false;}
    });

    let sortedFolders = [...folderOrder];
    realFolders.forEach(f => { if (!sortedFolders.includes(f)) sortedFolders.push(f); });
    sortedFolders = sortedFolders.filter(f => realFolders.includes(f));
    folderOrder = sortedFolders;
    localStorage.setItem('folderOrder', JSON.stringify(folderOrder));

    // Başlıklar
    const h1 = document.createElement('div'); h1.className='folder-group-title'; h1.innerText='Kütüphane'; sidebar.appendChild(h1);
    
    addSidebarItem('all', `Tümü (${allFiles.length})`, false);
    const favCount = allFiles.filter(f => favorites.includes(f.path)).length;
    addSidebarItem('fav', `★ Favoriler (${favCount})`, false);

    const h2 = document.createElement('div'); h2.className='folder-group-title'; h2.innerText='Klasörler'; sidebar.appendChild(h2);

    sortedFolders.forEach(folderName => {
        const count = allFiles.filter(f => f.cat === folderName).length;
        addSidebarItem(folderName, `${folderName} (${count})`, true);
    });
}

function addSidebarItem(id, text, isDraggable) {
    const div = document.createElement('div');
    div.className = `folder-item ${activeCat === id ? 'active' : ''}`;
    div.textContent = text;
    div.onclick = () => filterCat(id);
    
    if (isDraggable) {
        div.draggable = true;
        div.addEventListener('dragstart', (e) => {
            draggedData = { type: 'folder', id: id };
            e.dataTransfer.effectAllowed = 'move';
        });
        div.addEventListener('dragover', (e) => {
            e.preventDefault();
            if (draggedData && draggedData.type === 'folder' && draggedData.id !== id) div.classList.add('drag-target'); 
            else if (draggedData && draggedData.type === 'file') div.classList.add('drag-target');
        });
        div.addEventListener('dragleave', () => div.classList.remove('drag-target'));
        div.addEventListener('drop', (e) => {
            e.preventDefault();
            div.classList.remove('drag-target');
            if (draggedData.type === 'folder') {
                // Klasör Sıralama
                const fromIndex = folderOrder.indexOf(draggedData.id);
                const toIndex = folderOrder.indexOf(id);
                folderOrder.splice(fromIndex, 1);
                folderOrder.splice(toIndex, 0, draggedData.id);
                localStorage.setItem('folderOrder', JSON.stringify(folderOrder));
                renderSidebar();
            } else if (draggedData.type === 'file') {
                // Dosya Taşıma
                moveFile(draggedData.path, id);
            }
        });
        div.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            ctxTarget = { type: 'folder', name: id };
            showCtx(folderCtx, e);
        });
    } else {
         div.addEventListener('dragover', (e) => e.preventDefault());
    }
    sidebar.appendChild(div);
}

// --- GRID ---

function renderGrid(filterText = '') {
    grid.innerHTML = '';
    let list = [];

    if (activeCat === 'all') list = allFiles;
    else if (activeCat === 'fav') list = allFiles.filter(f => favorites.includes(f.path));
    else list = allFiles.filter(f => f.cat === activeCat);

    if (filterText) list = list.filter(f => f.name.toLowerCase().includes(filterText.toLowerCase()));

    list.sort((a,b) => {
        const fa = favorites.includes(a.path);
        const fb = favorites.includes(b.path);
        return (fa===fb)?0 : fa?-1:1;
    });

    list.forEach(f => {
        const el = document.createElement('div');
        el.className = 'card';
        el.draggable = true;

        // --- PREVIEW PATH FIX (file:/// + encodeURI) ---
        // Windows yollarındaki boşluklar ve özel karakterler için bu şart!
        const safePath = "file:///" + encodeURI(f.path.replace(/\\/g, '/'));
        const preview = document.createElement('div');
        preview.className = 'preview';
        const badges = document.createElement('div');
        badges.className = 'badge-row';

        
        if (f.type === 'image') {
           const img = document.createElement('img');
            img.dataset.src = safePath;
            img.src = safePath;
            img.alt = f.name;
            preview.appendChild(img);
        }
        else if (f.type === 'video' || f.type === 'mogrt') {
             const mp4Prev = f.path.replace('.mogrt', '.mp4');
            const src = fs.existsSync(mp4Prev) ? ("file:///" + encodeURI(mp4Prev.replace(/\\/g, '/'))) : (f.type === 'video' ? safePath : '');

            if (src) {
                const video = document.createElement('video');
                video.loop = true;
                video.muted = true;
                video.playsInline = true;
                video.preload = 'metadata';
                video.dataset.src = src;
                video.src = src;
                const source = document.createElement('source');
                source.dataset.src = src;
                source.src = src;
                source.type = getVideoMimeForPath(src);
                video.appendChild(source);
                preview.appendChild(video);
            } else {
                const icon = document.createElement('div');
                icon.className = 'icon-type';
                icon.textContent = '🎬';
                preview.appendChild(icon);
            }

            const badge = document.createElement('div');
            badge.className = 'asset-badge';
            badge.textContent = f.type === 'mogrt' ? 'MOGRT' : 'VIDEO';
            badges.appendChild(badge);
        }
        else if (f.type === 'audio') {
          const icon = document.createElement('div');
            icon.className = 'icon-type';
            icon.textContent = '🎵';
            preview.appendChild(icon);
            const badge = document.createElement('div');
            badge.className = 'asset-badge';
            badge.textContent = 'AUDIO';
            badges.appendChild(badge);
        }
        else if (f.type === 'preset' || f.type === 'ffx') {
            const icon = document.createElement('div');
            icon.className = 'icon-type';
            icon.style.color = '#3498db';
            icon.textContent = 'FX';
            preview.appendChild(icon);
            const badge = document.createElement('div');
            badge.className = 'asset-badge';
            badge.textContent = f.type === 'ffx' ? 'FFX' : 'PRESET';
            badges.appendChild(badge);
        }
        else if (f.type === 'text') {
            const box = document.createElement('div');
            box.className = 'text-preview';
            box.textContent = getTextPreviewSnippet(f.path);
            preview.appendChild(box);
            const badge = document.createElement('div');
            badge.className = 'asset-badge';
            badge.textContent = 'TEXT';
            badges.appendChild(badge);
        }

        const isFav = favorites.includes(f.path);
        const favStar = document.createElement('div');
        favStar.className = `fav-star ${isFav ? 'active' : ''}`;
        favStar.textContent = '★';
        favStar.onclick = (e) => {
            e.stopPropagation();
            toggleFav(f.path);
        };

       const title = document.createElement('div');
        title.className = 'title';
        title.textContent = f.name;

        preview.appendChild(badges);
        el.appendChild(favStar);
        el.appendChild(preview);
        el.appendChild(title);

        el.addEventListener('dragstart', (e) => {
            draggedData = { type: 'file', path: f.path };
            
            // Windows için düz slash formatı
            const cleanPath = f.path.replace(/\\/g, '/');
            
            // Presetler timeline'a sürüklenemez, hata vermemesi için kontrol edebiliriz ama
            // Adobe standart olarak dosya yolunu verir, Premiere kabul etmezse reddeder.
            // M4A ve MOV için bu yöntem çalışır.
            
            e.dataTransfer.clearData();
            e.dataTransfer.setData("com.adobe.cep.dnd.file.0", cleanPath);
            e.dataTransfer.setData("text/plain", cleanPath);
        });

        el.onclick = () => {
            if (f.type === 'mogrt') csInterface.evalScript(`insertMogrt(\"${f.path}\")`);
            else if (f.type === 'preset') csInterface.evalScript(`importPreset(\"${f.path}\")`);
            else if (f.type === 'ffx') csInterface.evalScript(`importAEPreset(\"${f.path}\")`);
            else if (f.type === 'text') csInterface.evalScript(`insertTextTemplate(\"${f.path}\")`);
            else csInterface.evalScript(`importMediaToTimeline(\"${f.path}\")`);
        };

         el.addEventListener('mouseenter', () => {
            activatePreview(el, f, safePath);
        });

         el.addEventListener('mouseleave', () => {
            deactivatePreview(el, f);
        });

        el.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            ctxTarget = { type: 'file', path: f.path, name: f.name };
            showCtx(fileCtx, e);
        });

        grid.appendChild(el);
    });
}

function activatePreview(el, file, safePath) {
    const img = el.querySelector('img');
    if (img && !img.src && img.dataset.src) {
        img.src = img.dataset.src;
    }

    const video = el.querySelector('video');
    if (video) {
        const source = video.querySelector('source');
        if (source && source.dataset.src && !source.src) source.src = source.dataset.src;
        if (!video.src && video.dataset.src) video.src = video.dataset.src;
        video.currentTime = 0;
        video.load();
        video.play().catch(() => {});
    }

    if (file.type === 'audio') {
        globalAudio.src = safePath;
        globalAudio.volume = 0.5;
        globalAudio.play().catch(() => {});
    }
}

function deactivatePreview(el, file) {
    const video = el.querySelector('video');
    if (video) { video.pause(); video.currentTime = 0; }

    if (file.type === 'audio') {
        globalAudio.pause();
        globalAudio.currentTime = 0;
    }
}

function getVideoMimeForPath(p) {
    const ext = path.extname(p).toLowerCase();
    if (ext === '.mov') return 'video/quicktime';
    if (ext === '.mkv') return 'video/x-matroska';
    if (ext === '.avi') return 'video/x-msvideo';
    return 'video/mp4';
}

function getTextPreviewSnippet(p) {
    try {
        const raw = fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
        return raw.slice(0, 140) + (raw.length > 140 ? '…' : '');
    } catch (e) {
        return 'Metin önizlemesi yüklenemedi';
    }
}

// --- OPERATIONS ---

function moveFile(filePath, targetCat) {
    if (targetCat === 'root' || targetCat === 'all' || targetCat === 'fav') return;
    
    const fileName = path.basename(filePath);
    const targetDir = path.join(rootPath, targetCat);
    const dest = path.join(targetDir, fileName);
    
    if (path.dirname(filePath).replace(/\\/g, '/') === targetDir.replace(/\\/g, '/')) return;

    try {
        fs.renameSync(filePath, dest); // TAŞIMA
        
        // Önizleme videosunu da taşı
        const ext = path.extname(filePath);
        const oldPrev = filePath.replace(ext, '.mp4');
        const newPrev = dest.replace(ext, '.mp4');
        if(fs.existsSync(oldPrev)) fs.renameSync(oldPrev, newPrev);
        
        loadFiles(); // YENİLE
    } catch(e) { alert("Taşıma hatası: " + e); }
}

function renameFile() {
    if (!ctxTarget || ctxTarget.type !== 'file') return;
    const newName = prompt("Yeni ad:", ctxTarget.name);
    if (newName && newName !== ctxTarget.name) {
        const dir = path.dirname(ctxTarget.path);
        const ext = path.extname(ctxTarget.path);
        const newPath = path.join(dir, newName + ext);
        try {
            fs.renameSync(ctxTarget.path, newPath);
            const oldPrev = ctxTarget.path.replace(ext, '.mp4');
            const newPrev = newPath.replace(ext, '.mp4');
            if (fs.existsSync(oldPrev)) fs.renameSync(oldPrev, newPrev);
            loadFiles();
        } catch(e) { alert("Hata: " + e); }
    }
    hideCtx();
}

function renameFolder() {
    if (!ctxTarget || ctxTarget.type !== 'folder') return;
    const newName = prompt("Klasör adı:", ctxTarget.name);
    if (newName && newName !== ctxTarget.name) {
        const oldPath = path.join(rootPath, ctxTarget.name);
        const newPath = path.join(rootPath, newName);
        try {
            fs.renameSync(oldPath, newPath);
            const idx = folderOrder.indexOf(ctxTarget.name);
            if(idx !== -1) folderOrder[idx] = newName;
            localStorage.setItem('folderOrder', JSON.stringify(folderOrder));
            if (activeCat === ctxTarget.name) activeCat = newName;
            loadFiles();
        } catch(e) { alert("Hata: " + e); }
    }
    hideCtx();
}

function createFolder() {
    const name = prompt("Klasör Adı:");
    if (name) {
        const p = path.join(rootPath, name);
        if(!fs.existsSync(p)) { fs.mkdirSync(p); loadFiles(); }
    }
}

function deleteFolder() {
    if(confirm("Klasör ve içindekiler silinsin mi?")) {
        const p = path.join(rootPath, ctxTarget.name);
        exec(`rmdir /s /q "${p.replace(/\//g, '\\')}"`, () => loadFiles());
    }
    hideCtx();
}

function deleteFile() {
    if(confirm("Silinsin mi?")) {
        try {
            fs.unlinkSync(ctxTarget.path);
            const prev = ctxTarget.path.replace(path.extname(ctxTarget.path), '.mp4');
            if(fs.existsSync(prev)) fs.unlinkSync(prev);
            loadFiles();
        } catch(e) { alert(e); }
    }
    hideCtx();
}

// --- UTILS ---
function filterCat(cat) { activeCat = cat; renderSidebar(); renderGrid(); }
function toggleFav(p) {
    if(favorites.includes(p)) favorites = favorites.filter(x=>x!==p);
    else favorites.push(p);
    localStorage.setItem('favorites', JSON.stringify(favorites));
    renderGrid();
}
function selectRoot() {
    const r = window.cep.fs.showOpenDialogEx(false, true, "Seç", rootPath);
    if(r.data[0]) { rootPath = r.data[0]; localStorage.setItem('rootPath', rootPath); loadFiles(); }
}
function setupGridDragDrop() {
    grid.ondragover = (e) => e.preventDefault();
    grid.ondrop = (e) => {
        e.preventDefault();
        const files = e.dataTransfer.files;
        if(files.length) {
            let destDir = rootPath;
            if (activeCat !== 'all' && activeCat !== 'fav' && activeCat !== 'root') destDir = path.join(rootPath, activeCat);
            for(let i=0; i<files.length; i++) {
                try { fs.copyFileSync(files[i].path, path.join(destDir, files[i].name)); } catch(e){}
            }
            loadFiles();
        }
    };
}
function showCtx(menu, e) {
    hideCtx();
    menu.style.display = 'block';
    menu.style.left = Math.min(e.clientX, window.innerWidth - 160) + 'px';
    menu.style.top = Math.min(e.clientY, window.innerHeight - 100) + 'px';
}
function showInExplorer() { exec(`explorer /select,"${ctxTarget.path.replace(/\//g, '\\')}"`); hideCtx(); }
function hideCtx() { fileCtx.style.display='none'; folderCtx.style.display='none'; }