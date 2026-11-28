const express=require("express");
const http=require("http");
const {Server}=require("socket.io");
const fs=require("fs"),path=require("path"),crypto=require("crypto");
const app=express(),server=http.createServer(app),io=new Server(server,{cors:{origin:true,methods:["GET","POST"]}});
const PORT=process.env.PORT||3000,FILE=path.join(__dirname,"users.json");
app.use((req,res,next)=>{
res.setHeader("Access-Control-Allow-Origin","*");
res.setHeader("Access-Control-Allow-Methods","GET,POST,OPTIONS");
res.setHeader("Access-Control-Allow-Headers","Content-Type");
if(req.method==="OPTIONS")return res.sendStatus(204);
next();
});
app.use(express.json());
function users(){try{return JSON.parse(fs.readFileSync(FILE,"utf8"))}catch{return {}}}
function hash(p,s){return crypto.scryptSync(p,s,64).toString("hex")}
const sessions=new Map();
app.get("/",(req,res)=>res.sendFile(path.join(__dirname,"index.html")));
app.post("/api/register",(req,res)=>{let username=String(req.body.username||"").trim(),password=String(req.body.password||"");if(!/^[a-zA-Z0-9_]{3,16}$/.test(username))return res.status(400).json({error:"Kullanıcı adı 3-16 karakter olmalı."});if(password.length<6)return res.status(400).json({error:"Şifre en az 6 karakter olmalı."});let db=users(),k=username.toLowerCase();if(db[k])return res.status(409).json({error:"Bu kullanıcı adı alınmış."});let salt=crypto.randomBytes(16).toString("hex");db[k]={username,salt,passwordHash:hash(password,salt)};fs.writeFileSync(FILE,JSON.stringify(db));let token=crypto.randomBytes(32).toString("hex");sessions.set(token,username);res.json({token,username});});
app.post("/api/login",(req,res)=>{let username=String(req.body.username||"").trim(),password=String(req.body.password||""),u=users()[username.toLowerCase()];if(!u||hash(password,u.salt)!==u.passwordHash)return res.status(401).json({error:"Kullanıcı adı veya şifre yanlış."});let token=crypto.randomBytes(32).toString("hex");sessions.set(token,u.username);res.json({token,username:u.username});});
const rooms=new Map();function code(){let s="ABCDEFGHJKLMNPQRSTUVWXYZ23456789",c;do{c=Array.from({length:6},()=>s[Math.random()*s.length|0]).join("")}while(rooms.has(c));return c;}
io.use((s,n)=>{let u=sessions.get(s.handshake.auth?.token);if(!u)return n(new Error("Önce giriş yapın."));s.username=u;n();});
function list(r){return [...r.players.values()]}
io.on("connection",s=>{
 function leave(){let c=s.roomCode,r=rooms.get(c);if(!r)return;s.leave(c);r.players.delete(s.id);io.to(c).emit("players",list(r));io.to(c).emit("systemMessage",s.username+" odadan ayrıldı.");if(!r.players.size)rooms.delete(c);s.roomCode=null;}
 function join(r){leave();s.join(r.code);s.roomCode=r.code;r.players.set(s.id,{id:s.id,username:s.username,x:0,z:0,yaw:0});io.to(r.code).emit("players",list(r));io.to(r.code).emit("systemMessage",s.username+" odaya katıldı.");}
 s.on("createRoom",(d,cb)=>{let name=String(d?.name||"").trim().slice(0,24);if(!name)return cb?.({error:"Oda ismi yazın."});let c=code(),r={name,code:c,players:new Map()};rooms.set(c,r);join(r);cb?.({name,code:c});});
 s.on("joinRoom",(d,cb)=>{let r=rooms.get(String(d?.code||"").trim().toUpperCase());if(!r)return cb?.({error:"Oda bulunamadı veya kapandı."});join(r);cb?.({name:r.name,code:r.code});});
 s.on("move",d=>{let r=rooms.get(s.roomCode),p=r?.players.get(s.id);if(!p)return;p.x=Math.max(-500,Math.min(500,Number(d.x)||0));p.z=Math.max(-500,Math.min(500,Number(d.z)||0));p.yaw=Number(d.yaw)||0;s.to(r.code).emit("playerMoved",p);});
 s.on("chat",m=>{let r=rooms.get(s.roomCode);m=String(m||"").trim().slice(0,180);if(r&&m)io.to(r.code).emit("chatMessage",{username:s.username,message:m});});
 s.on("disconnect",leave);
});
server.listen(PORT,()=>console.log("Düz Dünya sunucusu "+PORT+" portunda."));
