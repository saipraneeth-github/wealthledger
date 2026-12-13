import PDFDocument from "pdfkit";
import {createWriteStream} from "node:fs";
import {finished} from "node:stream/promises";

let balance=58500;
const money=n=>Math.abs(n).toFixed(2);
for (const [month,name,food,bill] of [["01","January",2500,1000],["02","February",2800,1200]]) {
 const path="WealthLedger-2027-"+month+"-Test.pdf";
 const doc=new PDFDocument({size:"A4",margin:0,userPassword:"Demo2027",pdfVersion:"1.7",info:{Title:name+" 2027 | WealthLedger test statement"}});
 const file=createWriteStream(path);
 doc.pipe(file);
 const ink="#15363d",green="#087963",muted="#516d74";
 const rect=(x,y,w,h,color)=>doc.rect(x,y,w,h).fill(color);
 const label=(s,x,y,size=10,color=ink,bold=false)=>doc.font(bold?"Helvetica-Bold":"Helvetica").fontSize(size).fillColor(color).text(s,x,y,{lineBreak:false});
 rect(0,0,596,142,ink);
 label("WEALTHLEDGER     /     SAMPLE STATEMENT",34,32,10,"#8ee5c9",true);
 label(name+" 2027",34,63,28,"white",true);
 label("SBI Test Account     /     Synthetic data only     /     INR",34,106,11,"white");
 const rows=[["01","NEFT/DEMO SALARY",60000],["02","UPI/DEMO RENT",-20000],["03","UPI/DEMO GROCERIES",-food],["04","UPI/DEMO INDEX FUND",-5000],["05","UPI/CITY POWER",-bill]];
 const debit=25000+food+bill;
 rect(32,166,531,74,"#e7f6f1");
 [["Opening balance",balance],["Total credit",60000],["Total debit",debit],["Closing balance",balance+60000-debit]].forEach(([title,value],i)=>{
 label(title,46+i*130,182,10,muted);
 label(money(value),46+i*130,202,14,green,true);
 });
 label("Account activity",32,279,16,ink,true);
 const line=(cells,y,bold=false)=>cells.forEach((s,i)=>{
 doc.font(bold?"Helvetica-Bold":"Helvetica").fontSize(10);
 label(s,[40,116,375,455,552][i]-(i>1?doc.widthOfString(s):0),y,10,bold?"white":ink,bold);
 });
 rect(32,312,531,32,green);
 line(["Date","Description","Debit","Credit","Balance"],323,true);
 rows.forEach(([day,text,value],i)=>{
 balance+=value;
 if(i%2===0)rect(32,344+i*44,531,44,"#f1f6f7");
 line([day+"/"+month+"/2027",text,value<0?money(value):"",value>0?money(value):"",money(balance)],361+i*44);
 });
 label("Test document only. No real bank account or payment is involved.",32,784,10,muted);
 doc.end();
 await finished(file);
 console.log(path,debit,balance);
}
