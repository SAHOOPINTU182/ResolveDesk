import mongoose from "mongoose";

const Schema = mongoose.Schema;
const Article = mongoose.models.KnowledgeArticle || mongoose.model("KnowledgeArticle", new Schema({ title:String, content:String, category:String, published:{type:Boolean,default:true}, views:{type:Number,default:0} },{timestamps:true}));
const Policy = mongoose.models.SlaPolicy || mongoose.model("SlaPolicy", new Schema({ name:String, category:String, targetMinutes:Number, priority:String, active:{type:Boolean,default:true} },{timestamps:true}));
const Survey = mongoose.models.CsatSurvey || mongoose.model("CsatSurvey", new Schema({ ticketId:String, customerId:String, rating:Number, comment:String, status:{type:String,default:"sent"} },{timestamps:true}));
const Chat = mongoose.models.ChatSession || mongoose.model("ChatSession", new Schema({ customerId:String, status:{type:String,default:"open"}, handoffTo:String, transcript:[{sender:String,content:String,at:Date}] },{timestamps:true}));
const Notice = mongoose.models.Notification || mongoose.model("Notification", new Schema({ userId:String, title:String, message:String, read:{type:Boolean,default:false} },{timestamps:true}));
const Setting = mongoose.models.SystemSetting || mongoose.model("SystemSetting", new Schema({ key:{type:String,unique:true}, value:Schema.Types.Mixed },{timestamps:true}));
const Audit = mongoose.models.AuditLog || mongoose.model("AuditLog", new Schema({ actor:String, action:String, target:String, details:String },{timestamps:true}));

export default function registerExtendedRoutes(app, emitDashboardUpdate = () => {}) {
 const User=mongoose.models.User, Ticket=mongoose.models.Ticket;
 const ok=(res,data)=>res.json(data); const audit=(actor,action,target,details="")=>Audit.create({actor,action,target,details}).catch(()=>{});
 // 8 User / role APIs
 app.get('/api/users',async(_,res)=>ok(res,await User.find().select('-password')));
 app.get('/api/users/:id',async(req,res)=>{const x=await User.findById(req.params.id).select('-password');x?ok(res,x):res.status(404).json({message:'User not found'});});
 app.patch('/api/users/:id/role',async(req,res)=>{const x=await User.findByIdAndUpdate(req.params.id,{role:req.body.role},{new:true}).select('-password');audit('Admin','role_changed',req.params.id,req.body.role);ok(res,x);});
 app.patch('/api/users/:id/status',async(req,res)=>ok(res,await User.findByIdAndUpdate(req.params.id,{active:req.body.active},{new:true}).select('-password')));
 app.delete('/api/users/:id',async(req,res)=>{await User.findByIdAndDelete(req.params.id);audit('Admin','user_deleted',req.params.id);ok(res,{message:'User deleted'});});
 // 10 Ticket APIs total including original 3; add 5
 app.get('/api/tickets/:id',async(req,res)=>{const x=await Ticket.findById(req.params.id);x?ok(res,x):res.status(404).json({message:'Ticket not found'});});
 app.delete('/api/tickets/:id',async(req,res)=>{await Ticket.findByIdAndDelete(req.params.id);ok(res,{message:'Ticket deleted'});});
 app.patch('/api/tickets/:id/assign',async(req,res)=>{const x=await Ticket.findById(req.params.id); if(!x) return res.status(404).json({message:'Ticket not found'}); const agent=req.body.agent||'Unassigned'; if(x.assignedAgent!==agent) { x.assignedAgent=agent; x.activity.push({type:'assigned',message:`Assigned to ${agent}.`,actor:req.body.actor||'Support Agent'}); await x.save(); emitDashboardUpdate(); } ok(res,x);});
 app.post('/api/tickets/:id/notes',async(req,res)=>{const x=await Ticket.findById(req.params.id); if(!x) return res.status(404).json({message:'Ticket not found'}); const content=String(req.body.content||'').trim(); if(!content) return res.status(400).json({message:'A note cannot be empty.'}); const author=req.body.author||'Support Agent'; x.internalNotes.push({author,content}); x.activity.push({type:'internal_note',message:'Added an internal note.',actor:author}); await x.save(); ok(res,x);});
 app.get('/api/tickets/:id/notes',async(req,res)=>{const x=await Ticket.findById(req.params.id);ok(res,x?.internalNotes||[]);});
 // 7 AI APIs total including original draft; add 4
 app.post('/api/ai/triage',async(req,res)=>ok(res,{category:/refund|bill|charg/i.test(req.body.text)?'Billing':'Other',priority:/urgent|fraud/i.test(req.body.text)?'Urgent':'Medium',sentiment:/angry|upset/i.test(req.body.text)?'Frustrated':'Neutral',confidence:78}));
 app.get('/api/tickets/:id/triage',async(req,res)=>{const x=await Ticket.findById(req.params.id);ok(res,x?.ai||{});});
 app.post('/api/tickets/:id/summary',async(req,res)=>{const x=await Ticket.findById(req.params.id);ok(res,{summary:x?.ai?.summary||x?.description?.slice(0,180)});});
 app.post('/api/tickets/:id/suggest-resolution',async(req,res)=>{const x=await Ticket.findById(req.params.id);ok(res,{suggestion:x?.ai?.draftReply||'Review the order details and reply with the next support step.'});});
 // 6 Chat APIs total including socket; add 5 REST
 app.get('/api/chats',async(_,res)=>ok(res,await Chat.find().sort({updatedAt:-1})));
 app.post('/api/chats',async(req,res)=>ok(res,await Chat.create({customerId:req.body.customerId,transcript:req.body.message?[{sender:'user',content:req.body.message,at:new Date()}]:[]})));
 app.get('/api/chats/:id',async(req,res)=>ok(res,await Chat.findById(req.params.id)));
 app.patch('/api/chats/:id/close',async(req,res)=>ok(res,await Chat.findByIdAndUpdate(req.params.id,{status:'closed'},{new:true})));
 app.post('/api/chats/:id/handoff',async(req,res)=>ok(res,await Chat.findByIdAndUpdate(req.params.id,{status:'handoff',handoffTo:req.body.agent},{new:true})));
 // 6 SLA APIs
 app.get('/api/sla/policies',async(_,res)=>ok(res,await Policy.find()));
 app.post('/api/sla/policies',async(req,res)=>ok(res,await Policy.create(req.body)));
 app.patch('/api/sla/policies/:id',async(req,res)=>ok(res,await Policy.findByIdAndUpdate(req.params.id,req.body,{new:true})));
 app.delete('/api/sla/policies/:id',async(req,res)=>{await Policy.findByIdAndDelete(req.params.id);ok(res,{message:'Policy deleted'});});
 app.get('/api/sla/breaches',async(_,res)=>ok(res,await Ticket.find({status:{$in:['Open','In Progress','Escalated']},slaDueAt:{$lt:new Date()}})));
 app.post('/api/tickets/:id/escalate',async(req,res)=>ok(res,await Ticket.findByIdAndUpdate(req.params.id,{status:'Escalated',assignedAgent:req.body.agent||'Supervisor'},{new:true})));
 // 6 knowledge base APIs
 app.get('/api/knowledge',async(_,res)=>ok(res,await Article.find({published:true})));
 app.post('/api/knowledge',async(req,res)=>ok(res,await Article.create(req.body)));
 app.get('/api/knowledge/search',async(req,res)=>ok(res,await Article.find({$or:[{title:{$regex:req.query.q||'', $options:'i'}},{content:{$regex:req.query.q||'', $options:'i'}}]})));
 app.get('/api/knowledge/:id',async(req,res)=>ok(res,await Article.findByIdAndUpdate(req.params.id,{$inc:{views:1}},{new:true})));
 app.patch('/api/knowledge/:id',async(req,res)=>ok(res,await Article.findByIdAndUpdate(req.params.id,req.body,{new:true})));
 app.delete('/api/knowledge/:id',async(req,res)=>{await Article.findByIdAndDelete(req.params.id);ok(res,{message:'Article deleted'});});
 // 5 analytics APIs
 app.get('/api/analytics/overview',async(_,res)=>ok(res,{tickets:await Ticket.countDocuments(),open:await Ticket.countDocuments({status:'Open'}),users:await User.countDocuments()}));
app.get('/api/analytics/agents',async(_,res)=>{ const data=await Ticket.aggregate([{ $group:{ _id:'$assignedAgent', tickets:{$sum:1}, resolved:{$sum:{$cond:[{$eq:['$status','Resolved']},1,0]}} } }]); ok(res,data); });
app.get('/api/analytics/ai-performance',async(_,res)=>{const data=await Ticket.aggregate([{ $group:{_id:'$ai.mode',count:{$sum:1},avgConfidence:{$avg:'$ai.confidence'}} }]);ok(res,data);});
app.get('/api/analytics/volume',async(_,res)=>{const data=await Ticket.aggregate([{ $group:{_id:'$category',count:{$sum:1}} }]);ok(res,data);});
app.get('/api/analytics/csat',async(_,res)=>{const data=await Survey.aggregate([{ $group:{_id:null,average:{$avg:'$rating'},responses:{$sum:1}} }]);ok(res,data);});
 // 4 CSAT APIs
 app.post('/api/csat',async(req,res)=>ok(res,await Survey.create(req.body)));
 app.get('/api/csat/ticket/:ticketId',async(req,res)=>ok(res,await Survey.find({ticketId:req.params.ticketId})));
 app.patch('/api/csat/:id',async(req,res)=>ok(res,await Survey.findByIdAndUpdate(req.params.id,req.body,{new:true})));
app.get('/api/csat/summary/all',async(_,res)=>{const data=await Survey.aggregate([{ $group:{_id:'$status',count:{$sum:1},score:{$avg:'$rating'}} }]);ok(res,data);});
 // 5 notification/admin APIs
 app.get('/api/notifications/:userId',async(req,res)=>ok(res,await Notice.find({userId:req.params.userId}).sort({createdAt:-1})));
 app.post('/api/notifications',async(req,res)=>ok(res,await Notice.create(req.body)));
 app.patch('/api/notifications/:id/read',async(req,res)=>ok(res,await Notice.findByIdAndUpdate(req.params.id,{read:true},{new:true})));
 app.get('/api/admin/settings',async(_,res)=>ok(res,await Setting.find()));
 app.put('/api/admin/settings/:key',async(req,res)=>ok(res,await Setting.findOneAndUpdate({key:req.params.key},{value:req.body.value},{new:true,upsert:true})));
 app.get('/api/admin/audit-logs',async(_,res)=>ok(res,await Audit.find().sort({createdAt:-1}).limit(100)));
}
