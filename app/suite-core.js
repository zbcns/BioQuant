/* BioQuant · offline analysis */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BioQuantSuite = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';

  // ---------------- 通用 ----------------
  function parseSci(v) {
    if (typeof v === 'number') return v;
    if (v === null || v === undefined) return NaN;
    let s = String(v).trim().replace(/\s/g, '').replace(/,/g, '');
    // 5×10^6 / 5x10^6 / 5*10^6 → 5e6
    s = s.replace(/[×xX*]10\^?/g, 'e').replace(/[×xX*]10/g, 'e');
    if (/^[-+]?\d*\.?\d+([eE][-+]?\d+)?$/.test(s)) return parseFloat(s);
    const m = s.match(/^([-+]?\d*\.?\d+)e\^([-+]?\d+)$/);
    if (m) return parseFloat(m[1]) * Math.pow(10, parseFloat(m[2]));
    return NaN;
  }
  function num(v, def) { const n = parseSci(v); return Number.isFinite(n) ? n : def; }
  function mean(a) { return a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN; }
  function sd(a) { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) * (v - m), 0) / (a.length - 1)); }
  function sem(a) { return a.length < 2 ? 0 : sd(a) / Math.sqrt(a.length); }
  function fmt(v, d) { if (!Number.isFinite(v)) return ''; const p = d === undefined ? 4 : d; return Number(v.toPrecision(p)).toString(); }
  function expFmt(v) { if (!Number.isFinite(v)) return '—'; if (v === 0) return '0'; const e = Math.floor(Math.log10(Math.abs(v))); const m = v / Math.pow(10, e); return fmt(m, 4) + ' × 10^' + e; }
  function splitList(s) { return String(s == null ? '' : s).split(/[,，;；\s]+/).map(parseSci).filter(Number.isFinite); }
  function linreg(pts) {
    const n = pts.length; if (n < 2) return null;
    let sx = 0, sy = 0; for (const p of pts) { sx += p.x; sy += p.y; }
    const mx = sx / n, my = sy / n;
    let sxx = 0, sxy = 0, syy = 0;
    for (const p of pts) { const dx = p.x - mx, dy = p.y - my; sxx += dx * dx; sxy += dx * dy; syy += dy * dy; }
    if (sxx === 0) return null;
    const slope = sxy / sxx, intercept = my - slope * mx;
    const r2 = syy === 0 ? 1 : (sxy * sxy) / (sxx * syy);
    return { slope, intercept, r2, n, mx, my };
  }
  function gammln(xx){ let x=xx,y=xx,tmp=x+5.5; tmp-=(x+0.5)*Math.log(tmp); let ser=1.000000000190015; const G=[76.18009172947146,-86.50532032941677,24.01409824083091,-1.231739572450155,0.1208650973866179e-2,-0.5395239384953e-5]; for(let j=0;j<6;j++){ y++; ser+=G[j]/y; } return -tmp+Math.log(2.5066282746310005*ser/x); }
  function betacf(a,b,x){ let qab=a+b,qap=a+1,qam=a-1; let c=1,d=1-qab*x/qap; if(Math.abs(d)<1e-30)d=1e-30; d=1/d; let h=d; for(let m=1;m<=200;m++){ const m2=2*m; let aa=m*(b-m)*x/((qam+m2)*(a+m2)); d=1+aa*d; if(Math.abs(d)<1e-30)d=1e-30; c=1+aa/c; if(Math.abs(c)<1e-30)c=1e-30; d=1/d; h*=d*c; aa=-(a+m)*(qab+m)*x/((a+m2)*(qap+m2)); d=1+aa*d; if(Math.abs(d)<1e-30)d=1e-30; c=1+aa/c; if(Math.abs(c)<1e-30)c=1e-30; d=1/d; const del=d*c; h*=del; if(Math.abs(del-1)<1e-12) break; } return h; }
  function betai(a,b,x){ if(x<=0) return 0; if(x>=1) return 1; const lbeta=Math.exp(gammln(a+b)-gammln(a)-gammln(b)+a*Math.log(x)+b*Math.log(1-x)); return x<(a+1)/(a+b+2)? lbeta*betacf(a,b,x)/a : 1-lbeta*betacf(b,a,1-x)/b; }
  function tTestP(t,df){ if(isNaN(t)||df<1) return NaN; if(Math.abs(t)>1e9) return 0; const x=df/(df+t*t); return betai(df/2,0.5,x); }
  // ---------------- qPCR Studio 板位规划 ----------------
  const ROW96 = 'ABCDEFGH', ROW384 = 'ABCDEFGHIJKLMNOP';
  function plateLayout(opt) {
    opt = opt || {};
    const plate = Number(opt.plate) === 384 ? 384 : 96;
    const rows = plate === 384 ? 16 : 8, cols = plate === 384 ? 24 : 12;
    const genes = (opt.genes || []).filter(Boolean);
    const samples = (opt.samples || []).filter(Boolean);
    const reps = Math.max(1, Math.floor(num(opt.reps, 3)));
    if (!genes.length || !samples.length || !Number.isInteger(Number(opt.reps ?? 3)) || Number(opt.reps ?? 3)<1) throw Error('请填写基因、样本和正整数重复数');
    if (genes.length * (samples.length + Number(!!opt.ntc)) * reps > plate) throw Error('所需孔数超过板容量，请调整后重新生成');
    const wells = [];
    let i = 0;
    const push = (sample, gene, rep, type) => {
      if (i >= rows * cols) return false;
      const r = Math.floor(i / cols), c = i % cols;
      wells.push({ pos: (plate === 384 ? ROW384 : ROW96)[r] + (c + 1), row: r, col: c, sample, gene, rep, type });
      i++; return true;
    };
    if (opt.byGene) {
      for (const g of genes) { for (const s of samples) for (let k = 0; k < reps; k++) push(s, g, k + 1, 'sample'); if (opt.ntc) for (let k = 0; k < reps; k++) push('NTC', g, k + 1, 'ntc'); }
    } else {
      for (const s of samples) { for (const g of genes) for (let k = 0; k < reps; k++) push(s, g, k + 1, 'sample'); }
      if (opt.ntc) for (const g of genes) for (let k = 0; k < reps; k++) push('NTC', g, k + 1, 'ntc');
    }
    return { plate, rows, cols, wells, used: wells.length, capacity: rows * cols, full: i >= rows * cols };
  }

  // ---------------- 图片排版 / 覆盖率 ----------------
  function layoutGeometry(opt) {
    opt = opt || {};
    const count = Math.max(1, Math.floor(num(opt.count, 1)));
    const cols = Math.max(1, Math.floor(num(opt.cols, 2)));
    const cellW = Math.max(20, num(opt.cellW, 300)), cellH = Math.max(20, num(opt.cellH, 220));
    const gap = Math.max(0, num(opt.gap, 12)), labelH = Math.max(0, num(opt.labelH, 22));
    const rows = Math.ceil(count / cols);
    const pad = Math.max(0, num(opt.pad, 16));
    const W = pad * 2 + cols * cellW + (cols - 1) * gap;
    const H = pad * 2 + rows * (cellH + labelH) + (rows - 1) * gap;
    const cells = [];
    for (let k = 0; k < count; k++) {
      const r = Math.floor(k / cols), c = k % cols;
      cells.push({ index: k, row: r, col: c, x: pad + c * (cellW + gap), y: pad + r * (cellH + labelH + gap), w: cellW, h: cellH, labelY: pad + r * (cellH + labelH + gap) + cellH + 2 });
    }
    return { W, H, cells, cols, rows, cellW, cellH, gap, labelH, pad, coverage: (count * cellW * cellH) / (W * H) };
  }

  // ---------------- Prism 友好格式 ----------------
  // Column 表：首行组名，其下各列为重复值（可直接粘贴进 Prism 的 Column 数据表）
  function prismColumn(groups) {
    const gs = groups || [];
    const max = Math.max(0, ...gs.map(g => (g.values || []).length));
    const lines = [gs.map(g => (g.name || '').replace(/[\t\n]/g, ' ')).join('\t')];
    for (let i = 0; i < max; i++) lines.push(gs.map(g => { const v = (g.values || [])[i]; return v === undefined || v === null || !Number.isFinite(Number(v)) ? '' : fmt(Number(v), 6); }).join('\t'));
    return lines.join('\n');
  }
  // XY 表：首列 X，其余列为各序列 Y
  function prismXY(x, series) {
    const ss = series || [], xs = x || [];
    const lines = [['X'].concat(ss.map(s => (s.name || '').replace(/[\t\n]/g, ' '))).join('\t')];
    for (let i = 0; i < xs.length; i++) lines.push([fmt(Number(xs[i]), 6)].concat(ss.map(s => { const v = (s.y || [])[i]; return v === undefined || v === null || !Number.isFinite(Number(v)) ? '' : fmt(Number(v), 6); })).join('\t'));
    return lines.join('\n');
  }


  function matrix(text) {
    return text.replace(/^\uFEFF/,'').split(/\r?\n/).filter(x=>x.trim()).map((line,i)=>{
      const sep=line.includes('\t')?'\t':line.includes(',')?',':line.includes('，')?'，':null;
      if(!sep)return line.trim().split(/\s+/);
      const cells=[];let q=false,s='';
      for(let j=0;j<line.length;j++){
        if(line[j]==='"'){
          if(q&&line[j+1]==='"'){s+='"';j++}else q=!q;
        }else if(!q&&line[j]===sep){cells.push(s.trim());s=''}else s+=line[j];
      }
      if(q)throw Error('第 '+(i+1)+' 行引号不完整');
      return [...cells,s.trim()];
    });
  }
  function positive(x,label) {
    const n=typeof x==='string'&&/[,，]|\d\s+\d/.test(x)?NaN:parseSci(x);
    if(!Number.isFinite(n)||n<=0)throw Error(label+' 必须是正数');
    return n;
  }
  function unique(a){ return [...new Set(a)]; }
  function groupBy(rows,key){
    const m=new Map();
    for(const r of rows){const k=key(r);if(!m.has(k))m.set(k,[]);m.get(k).push(r)}
    return [...m].map(([name,items])=>({name,items}));
  }
  function summarize(values){
    const n=values.length,m=mean(values),s=n>1?sd(values):null;
    return {values,n,mean:m,sd:s,sem:n>1?s/Math.sqrt(n):null,cv:n>1&&m!==0?s/Math.abs(m)*100:null};
  }
  function welch(a,b){
    if(a.length<2||b.length<2)return null;
    const u=sd(a)**2/a.length,v=sd(b)**2/b.length;
    if(!(u+v))return null;
    const df=(u+v)**2/(u*u/(a.length-1)+v*v/(b.length-1));
    return tTestP((mean(a)-mean(b))/Math.sqrt(u+v),df);
  }
  // Canonical relative input: group, biological ID, gene, Ct; repeated keys are technical wells.
  function parseRelative(text,format='auto'){
    const rows=matrix(text),h=rows[0]||[];
    if(!rows.length)throw Error('请先输入数据');
    const long=/^(组名|组别?|group|样本名?|名称|sample|name)$/i.test(h[0])&&/ct|cq|目的|目标/i.test(h.join(' '));
    const matrixHeader=/^(gene|基因.*|靶标|)$/i.test(h[0])||rows[1]?.[1]?.includes(',');
    if(format==='matrix'||(format==='auto'&&!long&&matrixHeader)){
      if(h.length<2||h.slice(1).some(s=>!s)||unique(h.slice(1)).length!==h.length-1)throw Error('请核对组名，首行每列需有唯一名称');
      const data=rows.slice(1);
      if(unique(data.map(r=>r[0])).length!==data.length)throw Error('基因名重复');
      return data.flatMap((r,i)=>{
        if(r.length!==h.length)throw Error('第 '+(i+2)+' 行列数不匹配，请用 Tab 分列、逗号分隔生物学重复');
        return r.slice(1).flatMap((cell,j)=>cell.split(/[,，;；]\s*|\s+/).map((ct,k)=>[h[j+1],String(k+1),r[0],ct]));
      });
    }
    const data=long||/^(Ct|Cq|目标.*|目的.*)$/i.test(h[1])?rows.slice(1):rows;
    const counts=new Map();
    return data.flatMap((r,i)=>{
      if(r.length===4)return [r];
      if(r.length!==3)throw Error('第 '+(i+1)+' 条记录应有 3 或 4 列');
      const id=String((counts.get(r[0])||0)+1);counts.set(r[0],+id);
      return [[r[0],id,'目的基因',r[1]],[r[0],id,'内参',r[2]]];
    });
  }
  function relative(rows,ref,ctrl,eff=1){
    if(!rows.length||!(eff>0&&eff<=2))throw Error('请核对数据与扩增效率 E（0 < E ≤ 2）');
    const records=rows.map(([group,id,gene,ct],i)=>{
      if(!group||!gene||!id)throw Error('第 '+(i+1)+' 行缺少组名、样本 ID 或基因名');
      return {group,id,gene,ct:positive(ct,'第 '+(i+1)+' 行 Ct')};
    });
    const targets=unique(records.map(r=>r.gene)).filter(x=>x!==ref);
    if(!targets.length)throw Error('请同时填写内参与目的基因');
    const bios=groupBy(records,r=>JSON.stringify([r.group,r.id])).map(({items})=>{
      const genes=new Map(groupBy(items,r=>r.gene).map(({name,items})=>[name,items.map(r=>r.ct)]));
      const get=g=>{if(!genes.has(g)) throw Error(items[0].group+' / '+items[0].id+' 缺少 '+g);return genes.get(g)};
      return {group:items[0].group,id:items[0].id,get};
    });
    return targets.map(gene=>{
      const samples=bios.map(({group,id,get})=>{
        const cts=get(gene),refs=get(ref);
        return {group,id,cts,refs,delta:mean(cts)-mean(refs)};
      });
      const control=samples.filter(s=>s.group===ctrl).map(s=>s.delta);
      if(!control.length)throw Error('请选择对照组');
      const baseline=mean(control);
      for(const s of samples){
        s.dd=s.delta-baseline;s.rq=(1+eff)**(-s.dd);
        if(!(s.rq>0&&Number.isFinite(s.rq)))throw Error('RQ 超出计算范围');
      }
      const groups=groupBy(samples,s=>s.group).map(({name,items})=>{
        const delta=items.map(x=>x.delta);
        return {name,...summarize(items.map(x=>x.rq)),delta,p:name===ctrl?null:welch(delta,control)};
      });
      return {gene,samples,groups,baseline};
    });
  }
  function absolute(standards,rows,ctrl){
    const pts=standards.flatMap(([copies,...cts],i)=>{
      if(!cts.length)throw Error('标准品缺少 Ct');
      const x=Math.log10(positive(copies,'标准品第 '+(i+1)+' 行浓度'));
      return cts.map(ct=>({x,y:positive(ct,'标准品第 '+(i+1)+' 行 Ct')}));
    });
    const fit=linreg(pts);
    if(!fit||fit.slope>=0||!Number.isFinite(fit.slope))throw Error('标准曲线需要至少两个不同的正浓度，斜率须为负');
    if(!rows.length)throw Error('请输入未知样本');
    const xs=pts.map(p=>p.x),lo=Math.min(...xs),hi=Math.max(...xs);
    const wells=rows.map(([group,ct,dilution,id],i)=>{
      if(!group)throw Error('样本第 '+(i+1)+' 行缺少组名');
      const y=positive(ct,'样本第 '+(i+1)+' 行 Ct'),d=positive(dilution==null||dilution===''?1:dilution,'稀释倍数');
      const x=(y-fit.intercept)/fit.slope,raw=10**x,value=raw*d;
      if(!Number.isFinite(value)||value<=0)throw Error('反算结果超出范围，请核对输入');
      return {group,id:id||group,x,y,d,raw,value,out:x<lo-1e-9||x>hi+1e-9};
    });
    const bios=groupBy(wells,w=>JSON.stringify([w.group,w.id])).map(({items})=>({
      group:items[0].group,id:items[0].id,...summarize(items.map(w=>w.value)),ct:mean(items.map(w=>w.y))
    }));
    const series=(a,fn)=>groupBy(a,r=>r.group).map(({name,items})=>({name,...summarize(items.map(fn))}));
    const copies=series(bios,r=>r.mean),base=copies.find(g=>g.name===ctrl)??copies[0];
    return {pts,fit,eff:10**(-1/fit.slope)-1,wells,bios,base:base.name,series:{
      well:series(wells,r=>r.value),copies,log:series(bios,r=>Math.log10(r.mean)),norm:series(bios,r=>r.mean/base.mean)
    }};
  }
  function pzfx(tables){
    const safe=s=>String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    if(!tables.length)throw Error('没有可导出的数据');
    const body=tables.map(({title,groups},i)=>{
      const tag=groups.length>104?'HugeTable':'Table',n=Math.max(...groups.map(g=>g.values.length));
      const cols=groups.map(({name,values})=>`<YColumn Width="120" Decimals="8" Subcolumns="1"><Title>${safe(name)}</Title><Subcolumn>${Array.from({length:n},(_,j)=>Number.isFinite(values[j])?'<d>'+values[j]+'</d>':'<d/>').join('')}</Subcolumn></YColumn>`).join('');
      return `<${tag} ID="Table${i}" XFormat="none" TableType="OneWay" EVFormat="AsteriskAfterNumber"><Title>${safe(title)}</Title>${cols}</${tag}>`;
    });
    return '<?xml version="1.0" encoding="UTF-8"?>\n<GraphPadPrismFile xmlns="http://graphpad.com/prism/Prism.htm" PrismXMLVersion="5.00"><TableSequence Selected="1">'+tables.map((_,i)=>'<Ref ID="Table'+i+'"/>').join('')+'</TableSequence>'+body.join('\n')+'</GraphPadPrismFile>';
  }
  return {parseSci,num,mean,sd,sem,fmt,expFmt,linreg,plateLayout,layoutGeometry,prismColumn,prismXY,
    matrix,unique,positive,groupBy,summarize,welch,parseRelative,relative,absolute,pzfx};
});
