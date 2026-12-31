// Small dependency-free PDF export. No financial data is transmitted to a service.
import {money,person,monthLabel} from './ui-model.mjs';
const ascii=s=>String(s).replace(/·/g,' | ').replace(/[–—−]/g,'-').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^\x20-\x7e]/g,'?');
const literal=s=>'('+ascii(s).replace(/[\\()]/g,'\\$&')+')';
const cash=n=>money(n).replace(/\s/g,'');
export function reportPDF(report,{budget=null,sample=false}={}){
 const {totals:t,previous:p}=report,lines=[];
 const add=(name,value='',style='normal')=>lines.push({name,value,style});
 const range=report.start+' to '+report.end;
 add(person(report.owner)+' · '+range,'','sub');
 if(sample)add('SAMPLE DATA ONLY','','sub');
 add('Income',cash(t.income_cents));add('Expenses',cash(t.expense_cents));add('Income less expenses',cash(t.net_income_cents),'bold');
 add('Comparison: '+report.priorStart+' to '+report.priorEnd,'','section');
 add('Income',cash(p.income_cents));add('Expenses',cash(p.expense_cents));add('Income less expenses',cash(p.net_income_cents));
 if(budget?.overall_cents){add('Monthly family budget','','section');add('Budget limit',cash(budget.overall_cents));add('Remaining / (over)',cash(budget.overall_cents-t.expense_cents));}
 if(report.months.length){add('Monthly recorded activity','','section');for(const m of report.months)add(monthLabel(m.month+'-01'),cash(m.income_cents)+' income / '+cash(m.expense_cents)+' expenses');}
 add('Spending by category','','section');
 for(const [name,amount] of report.categories)add(name,cash(amount));
 if(!report.categories.length)add('No expenses recorded.');
 if(budget&&Object.keys(budget.category_limits||{}).length){const spent=new Map(report.categories);add('Category budgets','','section');for(const [name,limit] of Object.entries(budget.category_limits))add(name,cash(spent.get(name)||0)+' / '+cash(limit));}
 add('Transfers and opening balances excluded from income and expenses.','','sub');
 add('Amounts in CAD. Based only on recorded transactions.','','sub');
 const objects=[null,null,null,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
 const pageIds=[],chunks=[];let chunk=[],height=0;
 const wrapped=lines.flatMap(row=>{
  const max=row.value?39:90,label=ascii(row.name),parts=[];
  for(let i=0;i<label.length;i+=max)parts.push(label.slice(i,i+max));
  return (parts.length?parts:['']).map((name,i)=>({...row,name,value:i?'':row.value}));
 });
 for(const row of wrapped){const h=row.style==='section'?30:22;if(height+h>645||(row.style==='section'&&height+h+22>645)){chunks.push(chunk);chunk=[];height=0;}chunk.push(row);height+=h;}if(chunk.length)chunks.push(chunk);
 const tx=(x,y,size,str,font='F1',color='0.15 0.15 0.15')=>`BT /${font} ${size} Tf ${color} rg 1 0 0 1 ${x} ${y} Tm ${literal(str)} Tj ET\n`;
 for(let i=0;i<chunks.length;i++){
  let stream='0.08 0.08 0.08 rg 0 718 612 74 re f\n'+tx(42,752,20,'Budget Family','F2','0.89 0.72 0.4')+tx(42,733,10,'Financial report','F1','1 1 1');
  let y=692;
  for(const row of chunks[i]){
   if(row.style==='section'){y-=9;stream+=tx(42,y,12,row.name,'F2','0.42 0.30 0.11');y-=21;}
   else {
    const font=row.style==='bold'?'F2':'F1',size=row.style==='sub'?9:10;
    const label=ascii(row.name),val=ascii(row.value);
    stream+=tx(42,y,size,label,font,row.style==='sub'?'0.35 0.35 0.35':undefined);
    if(val)stream+=tx(Math.max(285,570-val.length*5.6),y,size,val,font);
    y-=22;
   }
  }
  stream+=tx(42,35,9,`Budget Family | Page ${i+1} of ${chunks.length}`,'F1','0.4 0.4 0.4');
  const contentId=objects.length;objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}endstream`);
  const pageId=objects.length;objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`);pageIds.push(pageId);
 }
 objects[1]='<< /Type /Catalog /Pages 2 0 R >>';objects[2]=`<< /Type /Pages /Kids [${pageIds.map(id=>id+' 0 R').join(' ')}] /Count ${pageIds.length} >>`;
 let out='%PDF-1.4\n',offsets=[0];for(let i=1;i<objects.length;i++){offsets[i]=out.length;out+=i+' 0 obj\n'+objects[i]+'\nendobj\n';}
 const xref=out.length;out+='xref\n0 '+objects.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
 return new TextEncoder().encode(out);
}
const downloads=new Set();
export function clearReportDownloads(){for(const url of downloads)URL.revokeObjectURL(url);downloads.clear();}
export function downloadReport(report,options){
 const bytes=reportPDF(report,options),url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})),a=document.createElement('a');
 a.href=url;a.download='Budget-Family-'+person(report.owner)+'-'+report.value+'.pdf';a.rel='noopener';downloads.add(url);document.body.append(a);a.click();a.remove();setTimeout(()=>{URL.revokeObjectURL(url);downloads.delete(url);},60000);
}
