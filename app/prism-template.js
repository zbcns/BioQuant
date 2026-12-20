// Preserve a user's Prism analysis and graph definitions by changing only matched Column tables.
(() => {
  const elements=(node,name)=>[...node.children].filter(x=>x.localName===name);
  const read=(node,name)=>elements(node,name)[0];
  function fillTemplate(text,tables){
    const doc=new DOMParser().parseFromString(text,'application/xml');
    const root=doc.documentElement;
    if(root.localName!=='GraphPadPrismFile'||doc.doctype||doc.querySelector('parsererror'))throw Error('请选择 Prism 导出的 .pzfx 模板');
    const targets=[...root.children].filter(n=>['Table','HugeTable'].includes(n.localName));
    if(targets.length!==tables.length)throw Error('模板需要恰好 '+tables.length+' 张 Column 表，按结果顺序排列');
    const el=name=>doc.createElementNS(root.namespaceURI,name);
    targets.forEach((t,i)=>{
      const groups=tables[i].groups,columns=elements(t,'YColumn');
      if(t.getAttribute('TableType')!=='OneWay'||columns.length!==groups.length||read(t,'RowTitlesColumn')){
        throw Error('第 '+(i+1)+' 张表需要 '+groups.length+' 列 Column 数据，且不含行标题');
      }
      const n=Math.max(...groups.map(g=>g.values.length));
      columns.forEach((col,j)=>{
        const group=groups[j],sub=elements(col,'Subcolumn');
        if(sub.length!==1)throw Error('模板的每组应只有一列，请检查第 '+(i+1)+' 张表');
        let title=read(col,'Title');
        if(!title){title=el('Title');col.prepend(title)}
        title.textContent=group.name;
        sub[0].replaceChildren();
        for(let k=0;k<n;k++){
          const cell=el('d');if(Number.isFinite(group.values[k]))cell.textContent=group.values[k];sub[0].append(cell);
        }
      });
    });
    return '<?xml version="1.0" encoding="UTF-8"?>\n'+new XMLSerializer().serializeToString(root);
  }
  BQ.fillTemplate=fillTemplate;
  BQ.templateButton=(holder,filename,get)=>{
    const chooser=document.createElement('input');chooser.type='file';chooser.accept='.pzfx';chooser.hidden=true;
    const btn=BQ.button(holder,'套用 Prism 模板',()=>{get();chooser.click()});
    btn.title='选择已有图形的 .pzfx 文件，按顺序替换 Column 表数据并另存副本。模板的表数与分组列数需匹配。';
    holder.append(chooser);
    chooser.onchange=async()=>{
      try{
        const file=chooser.files[0];if(!file)return;
        const tables=get(),xml=fillTemplate(await file.text(),tables);
        BQ.download(filename+'_template.pzfx',xml,'application/xml');
      }catch(e){alert(e.message)}finally{chooser.value=''}
    };
  };
})();
