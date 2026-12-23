// Self-contained SVG figures for preview, report and vector export.
(() => {
  const {esc,download,guard}=BQ, S=BioQuantSuite;
  const fmt=x=>Number.isFinite(x)?S.fmt(x,5):'—';
  const text=(x,y,t,other='',align='middle')=>`<text x="${x}" y="${y}" text-anchor="${align}" ${other}>${esc(t)}</text>`;
  const line=(x,y,u,v,color='#263952',w=1.5)=>`<path d="M${x} ${y} L${u} ${v}" stroke="${color}" stroke-width="${w}" fill="none"/>`;
  const dot=(x,y,c,r=3.5)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="white" stroke-width=".8"/>`;
  function frame(w,h,title,body){
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}"><rect width="100%" height="100%" fill="#fff"/><g font-family="Arial,Microsoft YaHei,sans-serif" font-size="13" fill="#1a304c">${text(w/2,27,title,'font-weight="bold" font-size="17"')}${body}</g></svg>`;
  }
  function bars(groups,{title,ylabel,limit,err='sd',pairs=[]}){
    const width=Math.max(560,groups.length*94+160),x0=106,x1=width-22,step=(x1-x0)/groups.length;
    const bottom=320+24*pairs.length;
    const range=groups.flatMap(g=>[...g.values,g.mean-(g[err]||0),g.mean+(g[err]||0)]);
    const min=Math.min(0,...range),max=Math.max(0,...range);
    const span=max-min||1,lo=min<0?min-span*.05:0,hi=limit?Number(limit):max+span*(.1+pairs.length*.12);
    if(!Number.isFinite(hi)||hi<=max||hi<=0)throw Error('纵轴上限须高于数据及误差线');
    const Y=v=>bottom-(bottom-51)*(v-lo)/(hi-lo),X=i=>x0+(i+.5)*step;
    if(pairs.length&&Y(max)<50+21*pairs.length)throw Error('纵轴上限太低，比较标记没有足够空间');
    let body=line(x0,46,x0,bottom)+line(x0,Y(0),x1,Y(0))+text(0,0,ylabel,`transform="translate(18 ${(bottom+50)/2}) rotate(-90)"`);
    for(let t=0;t<=5;t++){
      const v=lo+(hi-lo)*t/5,y=Y(v);
      body+=line(x0-5,y,x0,y)+text(x0-9,y+4,S.fmt(v,3),'','end');
    }
    groups.forEach((g,i)=>{
      const x=X(i),w=Math.min(65,step*.56),v=g.mean,e=g[err];
      body+=`<rect x="${x-w/2}" y="${Math.min(Y(v),Y(0))}" width="${w}" height="${Math.abs(Y(v)-Y(0))}" fill="${['#b7cffc','#7fd2c8','#bcb2eb','#ffce90'][i%4]}" stroke="#233550" stroke-width="1.5"/>`;
      if(e!=null)body+=line(x,Y(v-e),x,Y(v+e))+[-1,1].map(k=>line(x-7,Y(v+k*e),x+7,Y(v+k*e))).join('');
      g.values.forEach((p,j)=>{body+=dot(x+(g.n===1?0:((j%9)/(Math.min(g.n,9)-1)-.5)*w*.72),Y(p),'#122a47')});
      body+=text(0,0,g.name,`transform="translate(${x+5} ${bottom+19}) rotate(-35)"`,'end');
    });
    pairs.forEach(({a,b,label},i)=>{
      const y=62+i*21;
      body+=line(X(a),y,X(b),y)+line(X(a),y,X(a),y+6)+line(X(b),y,X(b),y+6)+text((X(a)+X(b))/2,y-5,label);
    });
    const extra=Math.max(70,...groups.map(g=>Array.from(g.name).length*8+26));
    const left=Math.max(0,...groups.map((g,i)=>Array.from(g.name).length*11-X(i)+18));
    return frame(width+left,bottom+extra,title,`<g transform="translate(${left} 0)">${body}</g>`);
  }
  function curves(lines,{xlabel,ylabel,title}){
    const pts=lines.flatMap(l=>l.pts);
    if(!pts.length)throw Error('没有曲线数据');
    const extent=k=>pts.reduce(([a,b],p)=>[Math.min(a,p[k]),Math.max(b,p[k])],[Infinity,-Infinity]);
    const [xmin,xmax]=extent('x'),[ymin,ymax]=extent('y');
    const dx=xmax-xmin||1,dy=ymax-ymin||1;
    const X=x=>100+(x-xmin)/dx*440,Y=y=>293-(y-ymin)/dy*224;
    let body=line(83,49,83,310)+line(83,310,558,310)+text(315,355,xlabel)+text(0,0,ylabel,'transform="translate(17 184) rotate(-90)"');
    for(let t=0;t<=5;t++){
      const x=xmin+dx*t/5,y=ymin+dy*t/5;
      body+=line(X(x),310,X(x),315)+text(X(x),331,S.fmt(x,4))+line(78,Y(y),83,Y(y))+text(74,Y(y)+4,S.fmt(y,4),'','end');
    }
    lines.forEach(({pts,color,dots},i)=>{
      const c=color||['#265fc6','#049b88','#db9132','#8561c3','#bc3155','#359ab9'][i%6];
      if(dots)pts.forEach(p=>body+=dot(X(p.x),Y(p.y),c,4));
      else body+=`<polyline stroke="${c}" fill="none" stroke-width="1.8" points="${pts.map(p=>X(p.x)+','+Y(p.y)).join(' ')}"/>`;
    });
    return frame(586,375,title,body);
  }
  function standard(r){
    const x=r.pts.map(p=>p.x);
    return curves([{pts:[Math.min(...x),Math.max(...x)].map(x=>({x,y:r.fit.slope*x+r.fit.intercept})),color:'#465b75'},
      {pts:r.pts,dots:true,color:'#2265d9'},{pts:r.wells,dots:true,color:'#ee9134'}],
      {title:'标准曲线   ·   R² = '+fmt(r.fit.r2),xlabel:'log₁₀ (copies/µL)',ylabel:'Ct'});
  }
  function actions(holder,name,svg){
    const b=document.createElement('div');b.className='row';
    b.innerHTML='<button>下载 SVG</button><button>下载 PNG</button>';
    holder.append(b);
    b.firstChild.onclick=guard(()=>download(name+'.svg',svg,'image/svg+xml;charset=utf-8'));
    b.lastChild.onclick=()=>{
      const im=new Image();
      im.onload=guard(()=>{
        if(im.width*im.height>10000000)throw Error('图片过大，请导出 SVG');
        const cv=document.createElement('canvas');cv.width=im.width*2;cv.height=im.height*2;
        cv.getContext('2d').drawImage(im,0,0,cv.width,cv.height);
        const a=document.createElement('a');a.download=name+'.png';a.href=cv.toDataURL();a.click();
      });
      im.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
    };
  }
  function formats(holder,name,tables,html){
    const b=document.createElement('div');b.className='row';
    b.innerHTML='<button class="primary">Prism 数据表 .pzfx</button><button>复制 Prism 数据</button>'+(html?'<button>分析报告 HTML</button>':'');
    holder.append(b);
    BQ.templateButton(b,name,()=>tables);
    b.children[0].onclick=guard(()=>download(name+'.pzfx',S.pzfx(tables),'application/xml'));
    b.children[1].onclick=()=>BQ.prismDialog(S.prismColumn(tables.flatMap(t=>t.groups.map(g=>({...g,name:(tables.length>1?t.title+' · ':'')+g.name})))),name,'Column 表 · 每列保留独立重复');
    if(html)b.children[2].onclick=()=>download(name+'.html',`<!doctype html><meta charset="utf-8"><title>BioQuant · ${esc(name)}</title><style>body{max-width:1100px;margin:40px auto;font:14px/1.7 "Microsoft YaHei",sans-serif;color:#172f54}table{border-collapse:collapse;width:100%;font-size:13px}td,th{border:1px solid #ccc;text-align:center;padding:5px}svg{max-width:100%;height:auto}button{display:none}details>*{display:block}</style><h1>BioQuant · ${esc(name)}</h1><p>0.6.0 · ${new Date().toLocaleString()}</p>${html()}`,'text/html;charset=utf-8');
  }
  Object.assign(BQ,{fmt,bars,curves,standard,actions,formats});
})();
