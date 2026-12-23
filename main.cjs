const {app,BrowserWindow,dialog,screen}=require('electron');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
if(!app.requestSingleInstanceLock())app.quit();
let main;
app.on('second-instance',()=>{
 if(!main||main.isDestroyed())return;
 if(main.isMinimized())main.restore();
 main.focus();
});
app.whenReady().then(()=>{
 const {width:availableWidth,height:availableHeight}=screen.getPrimaryDisplay().workAreaSize;
 const width=Math.min(1360,Math.floor(availableWidth*0.95));
 const height=Math.min(900,Math.floor(availableHeight*0.94));
 main=new BrowserWindow({width,height,minWidth:Math.min(720,width),minHeight:Math.min(460,height),title:'BioQuant 实验图像分析',autoHideMenuBar:true,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true}});
 main.webContents.session.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']},(_d,cb)=>cb({cancel:true}));
 const zoom=Math.max(0.75,Math.min(1,width/1360,height/840));
 main.webContents.on('did-finish-load',()=>main.webContents.setZoomFactor(zoom));
 const helpUrl=pathToFileURL(path.join(__dirname,'app','help.html')).href;
 main.webContents.setWindowOpenHandler(({url})=>{
  if(url!==helpUrl)return {action:'deny'};
  return {action:'allow',overrideBrowserWindowOptions:{
   title:'BioQuant 使用说明',width:600,height:760,minWidth:330,minHeight:320,
   autoHideMenuBar:true,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true}
  }};
 });
 main.webContents.on('will-navigate',(event,url)=>{if(url!==main.webContents.getURL())event.preventDefault();});
 main.webContents.session.setPermissionRequestHandler((_webContents,_permission,callback)=>callback(false));
 main.webContents.session.on('will-download',(_event,item)=>{const destination=dialog.showSaveDialogSync(main,{title:'保存导出文件',defaultPath:item.getFilename()});if(destination)item.setSavePath(destination);else item.cancel();});
 main.loadFile(path.join(__dirname,'app','index.html'));
});
app.on('window-all-closed',()=>app.quit());
