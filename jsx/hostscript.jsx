// hostscript.jsx

function insertMogrt(mogrtPath) {
    var seq = app.project.activeSequence;
    if (!seq) return "error";
    var time = seq.getPlayerPosition();
    var targetTrack = seq.videoTracks[0];
    try {
        targetTrack.insertMGT(mogrtPath, time.ticks);
        return "success";
    } catch (e) { return e.toString(); }
}

function importMediaToTimeline(filePath) {
    var seq = app.project.activeSequence;
    if (!seq) {
        app.project.importFiles([filePath], true, app.project.rootItem, false);
        return;
    }
    var importStatus = app.project.importFiles([filePath], true, app.project.rootItem, false);
    if (!importStatus) return;
    var mediaItem = app.project.rootItem.children[app.project.rootItem.children.numItems - 1];
    var time = seq.getPlayerPosition();
    var targetTrack = seq.videoTracks[0];
    if (mediaItem) targetTrack.overwriteClip(mediaItem, time);
}

function importPreset(presetPath) {
    app.project.importFiles([presetPath], true, app.project.rootItem, false);
}