/* 呼嚕小窩後台：數據中心（0.6.00）。總覽、留存、英文轉換、內容與金幣、宣傳、品質、客服、實驗與大事記、財務、家長與班級。
   資料：users_stat（玩家摘要）、stat_day（每日彙總，由這裡的 DT.job 寫）、evt（逐筆事件，只在算彙總和看當天時讀）、
         舊的 bday、lsess（回補還沒有事件的日子）。計算都在 stat-core.js，這裡只管讀取、篩選和畫面。
   每個數字都要有：分子／分母、和上週同一天及前 4 週平均的差、人太少的提示、公式說明。還沒有的功能一律顯示「尚未開始收集」，不放假數字。
   定義與欄位：docs/analytics-data.md */
const SC=StatCore,DT_OLD=425;   // 每位玩家的每日列保存 14 個月，之後只留全日數字
const N_ACT={decor:'佈置房間',shop:'逛商店',pet:'照顧寵物',train:'訓練寵物',mini:'小遊戲',furn:'家具小時光',music:'聽音樂',focus:'番茄鐘',visit:'拜訪好友',team:'拼團',avatar:'換造型',album:'成長相簿',story:'商人故事',contest:'程度挑戰賽',tasks:'看任務',settings:'設定',room:'待在房間',english:'做英文',again:'再做一回合',leave:'離開遊戲'};
const N_EN={learn_menu:'學習選單',learn:'學習選單',practice:'自由練習',daily:'每日單字',daily_redo:'每日單字重做',again:'再來一次',placement:'程度測驗',need_learn:'貓的需求泡泡',swap:'用學習換用品',bag_empty:'空的收納箱',pet_train:'寵物訓練',desk:'書桌、電腦',meowtypo:'貓咪打字',exam_owner:'主人升級考',exam_pet:'寵物升級考',help_friend:'幫朋友',team_finish:'拼團收尾',team:'拼團',story:'商人故事',contest:'程度挑戰賽',album:'成長相簿',task:'任務清單',tasks:'任務清單',words:'單字本',other:'其他方式'};
const N_POS={dock:'下方工具列',tab:'手機分頁列',today:'手機今日清單',room:'房間裡',toast:'浮出提示',learn:'學習視窗',tasks:'任務視窗',need:'需求視窗',pet:'寵物視窗',visit:'好友房間',friends:'好友視窗',shop:'商店',storage:'收納箱',album:'相簿',contest:'挑戰賽視窗',story:'故事視窗',placement:'測驗視窗',study:'單字視窗'};
const N_TRIG={coins:'金幣不夠',need:'貓有需求',friend:'好友求助',levelup:'可以升級考'};
const N_WHY={other:'其他',raw:'其他',item:'買家具',wp:'買壁紙',fl:'買地板',view:'買窗景',theme:'買主題套組',supply:'買用品',pet:'寵物',pettool:'買寵物用具',petacc:'買寵物配件',merchant:'向商人買',closet:'買造型',gacha:'扭蛋',task:'每日任務',achieve:'成就',weekly:'每週獎勵',contest:'挑戰賽',contest_rank:'挑戰賽名次',en_grade:'程度測驗',furn:'家具小時光',help:'幫朋友',helped:'被朋友幫忙',lore:'商人故事',luck:'幸運事件',need:'滿足貓的需求',prize:'禮物盒',team:'拼團',focus:'番茄鐘',todo:'待辦清單',idle:'離線獎勵',en_daily:'英文：每日單字',en_practice:'英文：自由練習',en_need:'英文：貓的需求',en_train:'英文：寵物訓練',en_help:'英文：幫朋友',en_story:'英文：故事',en_team:'英文：拼團',en_levelgate:'英文：升級考',en_typo:'英文：貓咪打字',en_chal:'英文：挑戰'};
const N_SRC={'':'沒有標記',fb:'Facebook',ig:'Instagram',line:'LINE',threads:'Threads',youtube:'YouTube',school:'學校',referral:'朋友邀請','(direct)':'直接輸入網址',direct:'直接輸入網址',google:'Google 搜尋'};
const N_DEV={phone:'手機',tablet:'平板',desktop:'電腦'},N_OS={ios:'iOS',android:'Android',windows:'Windows',mac:'Mac',chromeos:'ChromeOS',other:'其他'};
const N_SO={friend_ask:'送出好友邀請',friend_yes:'成為好友',friend_drop:'刪除好友',visit:'拜訪',help:'幫忙朋友',helped:'得到朋友幫忙',team_new:'開團',team_join:'加入拼團',team_leave:'退出拼團',team_invite:'邀請拼團',team_full:'滿團',team_done:'拼團達標',team_claim:'領拼團獎勵',team_end:'拼團結束'};
const N_ERR={load:'載入失敗',enter:'進房間太慢或失敗',save:'存檔失敗',perm:'權限被拒',conflict:'存檔衝突',toobig:'存檔太大',auth:'登入失敗',jserr:'程式錯誤',net:'斷線',other:'其他'};
const N_ST={fresh:['今天剛註冊','今天註冊'],current:['現役','今天來了，前 6 天內也來過'],back7:['短期回來','今天來了，上次是 7–29 天前'],back30:['長期回來','今天來了，上次是 30 天以上前'],risk:['有風險','7 天內來過，今天沒來'],dozing:['快沉睡','7–29 天沒來'],asleep:['沉睡','30 天以上沒來'],never:['沒進過房間','註冊了，但沒有上線紀錄']};
const dn=(m,k)=>m[k]||BMINI&&BMINI[k]||k||'–',mmdd=d=>+d.slice(5,7)+'/'+ +d.slice(8,10),wdz=d=>'日一二三四五六'[SC.dow(d)];
const DARK=()=>Theme.cur()==='dark',DC=()=>DARK()?['#a878c8','#b97a1c','#5b8edb','#d9667c']:['#8c5aa8','#c98a14','#2f6fc8','#d9566f'];
const DGREY=()=>DARK()?'#6d6480':'#b9aeb9';

const DT={users:new Map(),days:new Map(),conf:{},ms:[],loaded:false,busy:null,at:0,q:[],n:0,F:{who:'real',src:'',role:'',gr:'',grp:'',dev:'',ver:'',nu:'',how:''},errs:[],mem:new Set(),live:{day:'',evts:new Map(),max:0,at:0},PAGES:{},
 // ---------- 讀取 ----------
 today(){return SC.gday(Date.now())},
 async sync(full){const N=(this.errs=[]),step=t=>{this.say(t)};
  step('讀取玩家摘要…');const u=await syncStore('ustat',{coll:'users_stat',field:'at',map:(x,d)=>{x.at=msOf(x.at);x.u=d.id;for(const k of ['reg','last'])if(x[k]&&typeof x[k]!=='number')x[k]=msOf(x[k]);return x}},full);this.users=new Map(u.rows.map(x=>[x.u,x]));
  step('讀取每日彙總…');const s=await syncStore('sday',{coll:'stat_day',field:'at',map:x=>{x.at=msOf(x.at);return x}},full);this.stored=SC.unpack(s.rows);
  if(Admin.canV('players')&&!(Admin.players||[]).length)await Admin.loadPlayers();
  if(!S.raw.length){step('讀取學習紀錄…');await Admin.loadFirestore()}
  if(!B.loaded&&['dashboard','behavior','oprep','players','data'].some(k=>Admin.canV(k))){step('讀取使用行為…');await Admin.loadBehavior()}
  await this.manual();return N},
 // 人工登記的資料：大事記、花費、實驗、成本、客服案件、目標（看得到哪幾種依權限）
 M:{milestones:[],mkt_spend:[],experiments:[],tickets:[],costs:[]},
 PERM:{milestones:'dashboard',mkt_spend:'mkt',experiments:'plan',tickets:'cs',costs:'fin'},
 async manual(only){const {F,db}=await firebase();for(const c in this.PERM){if(only&&c!==only)continue;if(!Admin.canV(this.PERM[c])&&!(c==='milestones'&&Admin.canV('plan'))&&!(c==='mkt_spend'&&Admin.canV('fin')))continue;try{const s=await F.getDocs(F.query(F.collection(db,c),F.limit(5000)));this.M[c]=s.docs.map(d=>Object.assign({id:d.id},d.data()))}catch(e){this.errs.push(c+' '+(e.code||e.message))}}},
 say(t){const e=$('dt-msg');if(e)e.textContent=t},
 // 某一天的事件；今天的只補讀新的
 async evts(day){const {F,db}=await firebase(),out=[];let last=null;for(;;){const p=[F.where('day','==',day)];if(last)p.push(F.startAfter(last));p.push(F.limit(500));const s=await F.getDocs(F.query(F.collection(db,'evt'),...p));s.forEach(d=>{const x=d.data();x.at=msOf(x.at);x._id=d.id;out.push(x)});if(s.size<500)break;last=s.docs[s.docs.length-1]}return out},
 async liveEvts(day){const L=this.live;if(L.day!==day){L.day=day;L.evts=new Map();L.max=0}
  let rows;if(!L.max)rows=await this.evts(day);else{const {F,db}=await firebase(),s=await F.getDocs(F.query(F.collection(db,'evt'),F.where('at','>',F.Timestamp.fromMillis(L.max-6e4)),F.limit(5000)));rows=s.docs.map(d=>{const x=d.data();x.at=msOf(x.at);x._id=d.id;return x}).filter(x=>x.day===day)}
  for(const x of rows){L.evts.set(x._id,x);L.max=Math.max(L.max,x.at)}return [...L.evts.values()]},
 index(){const g=(rows,f)=>{const m=new Map();for(const r of rows){const d=f(r);if(d)(m.get(d)||m.set(d,[]).get(d)).push(r)}return m};this.iL=g(S.raw,r=>r.t0?SC.gday(r.t0):'');this.iB=g(B.raw,r=>r.d)},
 src(day,evts){const st=this.stored&&this.stored.get(day);return {evts,lsess:(this.iL.get(day)||[]),bday:(this.iB.get(day)||[]),users:this.users,info:this.info(),prev:st?st.rows:[]}},
 info(){const m=new Map();for(const u of window.TEST_UIDS||[])m.set(u,{test:true});if(window.PLAYER_INFO)for(const [u,p] of PLAYER_INFO)if(p&&p.group)m.set(u,Object.assign(m.get(u)||{},{group:p.group}));return m},
 good(day){const x=this.stored&&this.stored.get(day);return !!(x&&x.sum&&x.sum.v>=SC.V&&(x.sum.old||x.got>=x.parts))},
 first(){let lo='';const t=this.today();for(const k of [...this.iL.keys(),...this.iB.keys(),...[...this.users.values()].filter(u=>u.reg&&!u.old).map(u=>SC.gday(u.reg))])if(k>='2025-01-01'&&k<=t&&(!lo||k<lo))lo=k;for(const k of (this.stored||new Map()).keys())if(!lo||k<lo)lo=k;return lo?[lo,SC.addDay(t,-DT_OLD)].sort()[1]:t},
 canSave(){return Admin.canE('data')},
 async save(day,b){const {F,db}=await firebase(),P=SC.pack(day,b),old=this.stored&&this.stored.get(day);for(const p of P)await F.setDoc(F.doc(db,'stat_day',p.id),Object.assign({},p.doc,{at:F.serverTimestamp()}));for(let i=P.length;i<(old?old.parts:0);i++)await F.deleteDoc(F.doc(db,'stat_day',day+'_'+i))},
 async make(day,save){const b=SC.build(day,this.src(day,await this.evts(day)));if(save)await this.save(day,b);return Object.assign({day,at:Date.now(),got:1,parts:1},b)},
 async load(full){if(Admin.me.offline)return;if(this.busy)return this.busy;return this.busy=(async()=>{try{await this.sync(full);this.index();const t=this.today(),lo=this.first();this.days=new Map();let made=0;const miss=[];
   for(let d=lo;d<t;d=SC.addDay(d,1))if(this.good(d))this.days.set(d,this.stored.get(d));else miss.push(d);
   for(let i=0;i<miss.length;i+=6){this.say(`計算 ${mmdd(miss[i])} 起的彙總…（${made}／${miss.length}）`);await Promise.all(miss.slice(i,i+6).map(async d=>{this.days.set(d,await this.make(d,this.canSave()));made++}))}
   this.days=new Map([...this.days].sort((x,y)=>x[0]<y[0]?-1:1));
   this.say('讀取今天的紀錄…');this.days.set(t,Object.assign({day:t},SC.build(t,this.src(t,await this.liveEvts(t)))));
   this.loaded=true;this.at=Date.now();this.model=null;this.say('');if(!this.range)this.initRange()}
  catch(e){console.error(e);this.fail=e.code==='permission-denied'?'讀取被拒：這個帳號沒有權限，或 firestore.rules 還沒發布最新版。':'讀取失敗：'+(e.message||e);this.say(this.fail)}finally{this.busy=null}})()},
 // 每天 06:30 後算前一天，並重算再前三天（補晚到的資料）；超過 14 個月的只留全日數字。監控分頁會叫它。
 async job(){const now=Date.now(),h=new Date(now+8*36e5).toISOString().slice(11,16),t=this.today(),y=SC.addDay(t,-1),K='purr-admin.statjob';if(h<'06:30'&&h>='06:00')return null;let s={};try{s=JSON.parse(localStorage.getItem(K)||'{}')}catch(e){}if(s.day===y||(s.try&&now-s.try<20*6e4))return null;s.try=now;localStorage.setItem(K,JSON.stringify(s));
  if(this.busy)await this.busy;await this.sync();if(this.errs.length)console.warn('[stat]',this.errs);await Admin.loadFirestore();await Admin.loadBehavior();this.index();const lo=this.first(),did=[];
  for(let d=lo;d<=y;d=SC.addDay(d,1))if(!this.good(d)||d>=SC.addDay(y,-3)){await this.make(d,true);did.push(d)}
  const cut=SC.addDay(t,-DT_OLD),{F,db}=await firebase();for(const [d,x] of this.stored)if(d<cut&&!x.sum.old){await F.setDoc(F.doc(db,'stat_day',d+'_0'),{v:SC.V,day:d,i:0,parts:1,kind:'r',n:0,data:'[]',sum:Object.assign({},x.sum,{old:1}),at:F.serverTimestamp()});for(let i=1;i<x.parts;i++)await F.deleteDoc(F.doc(db,'stat_day',d+'_'+i))}
  s.day=y;localStorage.setItem(K,JSON.stringify(s));this.loaded=false;return did},

 // ---------- 篩選 ----------
 initRange(){const b=$('dt-bar');this.range=rangeCtl('dt',()=>this.render(),()=>spanOf([...this.days.keys()]),'30');this.range.reset();
  $('dt-reload').onclick=async()=>{B.loaded=false;S.raw=[];$('dt-reload').disabled=true;await this.load();$('dt-reload').disabled=false;this.render()};
  for(const [id,k] of [['dt-who','who'],['dt-src','src'],['dt-role','role'],['dt-gr','gr'],['dt-grp','grp'],['dt-dev','dev'],['dt-ver','ver'],['dt-nu','nu'],['dt-how','how']])$(id).onchange=()=>{this.F[k]=$(id).value;this.model=null;this.render()};
  $('dt-clear').onclick=()=>{for(const k in this.F)this.F[k]=k==='who'?'real':'';this.model=null;this.fill();this.render()}},
 fill(){const src=new Set(),grp=new Set(),ver=new Set();for(const x of this.days.values())for(const r of x.rows){if(r.s)src.add(r.s[0]);if(r.ver)ver.add(r.ver);if(r.g)grp.add(r.g)}for(const s of this.users.values())if(s.src)src.add(s.src);if(window.PLAYER_INFO)for(const [,p] of PLAYER_INFO)if(p.group)grp.add(p.group);
  const set=(id,k,o)=>{$(id).replaceChildren(...o.map(([v,t])=>new Option(t,v)));$(id).value=this.F[k];if($(id).selectedIndex<0){this.F[k]='';$(id).selectedIndex=0}},V=s=>[...s].filter(Boolean).sort();
  set('dt-who','who',[['real','真實玩家'],['test','測試帳號'],['all','全部']]);set('dt-src','src',[['','全部來源'],['-','沒有標記'],...V(src).map(x=>[x,N_SRC[x]||x])]);set('dt-role','role',[['','全部身分'],['adult','本人已滿 18 歲'],['parent','未滿 18 歲，家長同意'],['-','還沒同意']]);
  set('dt-gr','gr',[['','全部年級'],['lo','小一、小二'],['e','小三到小六'],['j','國中'],['s','高中'],['-','不知道']]);set('dt-grp','grp',[['','全部批次'],['-','沒有批次'],...V(grp).map(x=>[x,x])]);set('dt-dev','dev',[['','全部裝置'],['phone','手機'],['tablet','平板'],['desktop','電腦'],['pwa','安裝到桌面']]);
  set('dt-ver','ver',[['','全部版本'],...V(ver).reverse().map(x=>[x,x])]);set('dt-nu','nu',[['','新舊玩家'],['new','註冊 7 天內'],['old','註冊超過 7 天']]);set('dt-how','how',[['','全部加入方式'],['self','自己加入'],['class','整班或後台建立']])},
 regOf(u){const s=this.users.get(u);return s&&s.reg?SC.gday(s.reg):''},
 grpOf(u,r){return (r&&r.g)||cohortOf(u)||''},
 pass(r,d,R){const f=this.F;if(f.src&&(f.src==='-'?(r.s&&r.s[0]):!r.s||r.s[0]!==f.src))return false;if(f.role&&(f.role==='-'?r.rl:r.rl!==f.role))return false;
  if(f.gr){const g=r.gr||0,b=!g?'-':g<=2?'lo':g<=6?'e':g<=9?'j':'s';if(b!==f.gr)return false}if(f.grp){const g=this.grpOf(r.u,r);if(f.grp==='-'?g:g!==f.grp)return false}
  if(f.dev&&(f.dev==='pwa'?!(r.d&&r.d[3]):!r.d||r.d[0]!==f.dev))return false;if(f.ver&&r.ver!==f.ver)return false;
  if(f.nu&&d&&R){const n=SC.diff(R.d,d)<7;if((f.nu==='new')!==n)return false}if(f.how){const c=!!this.grpOf(r.u,r)||!!(Admin.reg&&Admin.reg[r.u]);if((f.how==='class')!==c)return false}return true},
 filtered(){return Object.entries(this.F).some(([k,v])=>k==='who'?v!=='real':v)},
 get MD(){if(!this.model){const f=this.F,any=['src','role','gr','grp','dev','ver','nu','how'].some(k=>f[k]);this.model=SC.model(this.days,this.users,{now:this.today(),who:f.who,test:u=>!!(window.TEST_UIDS&&TEST_UIDS.has(u)),filter:any?(r,d,R)=>this.pass(r,d,R):null,vfilter:any?v=>(!f.src||(f.src==='-'?!(v.s&&v.s[0]):v.s&&v.s[0]===f.src))&&(!f.dev||(f.dev==='pwa'?v.d&&v.d[3]:v.d&&v.d[0]===f.dev))&&(!f.ver||v.ver===f.ver):null})}return this.model},
 get lo(){return [$('dt-from').value,this.MD.lo].sort()[1]},get hi(){return [$('dt-to').value,this.today()].sort()[0]},
 // 最後一個過完的日子（選到今天時，每日數字以昨天為準）
 get day(){const t=this.today();return this.hi>=t?SC.addDay(t,-1):this.hi},

 // ---------- 畫面 ----------
 async open(id){const P=this.PAGES[id];if(!P)return;const box=$(id+'-body'),bar=$('dt-bar');box.parentElement.prepend(bar);bar.classList.remove('hidden');this.page=id;for(const k in this.PAGES)if(k!==id)$(k+'-body').innerHTML='';   // 每一頁共用編號，只留目前這一頁
 
  if(Admin.me.offline){bar.classList.add('hidden');box.innerHTML='<section><h2>需要登入</h2><p class="why">這一頁讀取線上資料，請先登入。</p></section>';return}
  if(!this.loaded){box.innerHTML='';await this.load();if(this.page!==id||Admin.page!==id)return;if(!this.loaded){box.innerHTML=`<section><h2>沒有讀到資料</h2><p class="why">${esc(this.fail||'')}</p></section>`;return}this.fill()}
  this.render()},
 render(){const id=this.page;if(!id||!this.loaded||Admin.page!==id)return;const M=this.MD;for(const k in S.charts)if(k.startsWith('dt-c')){S.charts[k].destroy();delete S.charts[k]}this.q=[];this.n=0;let h;try{h=this.PAGES[id].call(this,M,this.lo,this.hi)}catch(e){console.error(e);h=`<section><h2>畫面出錯</h2><p class="why">${esc(e.message)}</p></section>`}
  const old=M.keys.filter(k=>k>=this.lo&&k<=this.hi&&M.rows(k).some(r=>r.hs)).length,ns=this.nsCount(this.lo,this.hi);
  $('dt-note2').innerHTML=`更新 ${new Date(this.at).toLocaleTimeString('zh-TW',{hour12:false,hour:'2-digit',minute:'2-digit'})}・遊戲日 06:00 換日・已排除測試帳號${this.F.who!=='real'?'<b>（目前選了'+(this.F.who==='test'?'測試帳號':'全部')+'）</b>':''}${this.filtered()?'・<b>已套用篩選</b>':''}${old?`・${old} 天是舊紀錄補算，沒有入口與活動順序`:''}${ns?`・${ns} 人日關閉分享，只計入上線`:''}`;
  $(id+'-body').innerHTML=h;for(const f of this.q)try{f()}catch(e){console.error(e)}},
 nsCount(a,b){let n=0;this.MD.each(a,b,r=>{if(r.ns)n++});return n},
 tip(t){return t?`<span class="tip" tabindex="0" data-tip="${esc(t)}">i</span>`:''},
 sec(t,tip,h,why){return `<section><h2>${t}${this.tip(tip)}</h2>${why?`<p class="why">${why}</p>`:''}${h}</section>`},
 T(head,rows,o={}){if(!rows.length)return `<p class="note">${o.empty||'這段期間沒有資料。'}</p>`;const id='dt-t'+this.n++;this.q.push(()=>table(id,head,rows,o));return `<div class="tbl" style="max-height:${o.h||460}px"><table id="${id}"></table></div>`},
 C(cfg,h=260){const id='dt-c'+this.n++;this.q.push(()=>chart(id,cfg));return `<div class="chart" style="height:${h}px"><canvas id="${id}"></canvas></div>`},
 // 比例：人數不到 30 只寫幾人中的幾人
 rt(k,n,u='人'){if(!n)return '–';return n<30?`${fmt(n)} ${u}中 ${fmt(k)} ${u}`:`${(k/n*100).toFixed(0)}%`},
 rv(k,n,u){return {v:n?k/n:-1,h:n?`<span${n<30?' class="muted"':''}>${this.rt(k,n,u)}</span> <small class="muted">${n<30?'':fmt(k)+'／'+fmt(n)}</small>`:'–'}},
 few(n){return n<30?`<small class="muted">（只有 ${fmt(n)} 人，僅供參考）</small>`:''},
 kpi(name,val,sub,o={}){return `<div class="kpi ${o.c||''}"><b>${val}</b><span>${name}${this.tip(o.tip)}</span>${sub?`<small class="dt-sub">${sub}</small>`:''}</div>`},
 judge(v,good,bad,up=true){if(v==null||isNaN(v))return '';return up?(v>=good?'good':v<bad?'bad':'warn'):(v<=good?'good':v>bad?'bad':'warn')},
 // 和上週同一天、前 4 週同一天平均比
 vs(f,d){const M=this.MD,has=x=>this.days.has(x),a=has(SC.addDay(d,-7))?f(SC.addDay(d,-7)):null,w=[1,2,3,4].map(i=>SC.addDay(d,-7*i)).filter(has).map(f).filter(x=>x!=null),m=w.length>=2?SC.sum(w)/w.length:null,v=f(d),g=(x,l,isP)=>x==null?'':isP?`${l} ${v-x>=0?'+':'−'}${Math.abs((v-x)*100).toFixed(0)} 點`:`${l} ${v-x>=0?'+':'−'}${fmt(Math.abs(v-x),Number.isInteger(x)&&Number.isInteger(v)?0:1)}`;return {v,a,m,txt:isP=>[g(a,'比上週同一天',isP),g(m,`比前 ${w.length} 週平均`,isP)].filter(Boolean).join('・')||'還沒有上週可比'}},
 line(labels,sets,o={}){const c=DC();return {type:'line',data:{labels,datasets:sets.map((s,i)=>Object.assign({label:s[0],data:s[1],borderColor:s[2]||c[i],backgroundColor:s[2]||c[i],borderWidth:2,pointRadius:labels.length>45?0:3,pointHoverRadius:5,tension:0,spanGaps:false},s[3]||{}))},options:{interaction:{mode:'index',intersect:false},plugins:{legend:{display:sets.length>1,position:'bottom'},tooltip:o.tt?{callbacks:o.tt}:{}},scales:{y:{beginAtZero:true,max:o.max,title:{display:!!o.y,text:o.y},ticks:o.pct?{callback:v=>Math.round(v*100)+'%'}:{}},x:{grid:{display:false},ticks:{maxRotation:0,autoSkip:true}}}},plugins:o.marks===false?[]:[this.marks(o.days)]}},
 bars(labels,sets,o={}){const c=DC();return {type:'bar',data:{labels,datasets:sets.map((s,i)=>({label:s[0],data:s[1],backgroundColor:s[2]||c[i],borderRadius:4,maxBarThickness:28,borderSkipped:o.stack?false:'start',borderWidth:o.stack?1:0,borderColor:getComputedStyle(document.documentElement).getPropertyValue('--card').trim()}))},options:{indexAxis:o.h?'y':'x',interaction:{mode:'index',intersect:false,axis:o.h?'y':'x'},plugins:{legend:{display:sets.length>1,position:'bottom'},tooltip:o.tt?{callbacks:o.tt}:{}},scales:{[o.h?'x':'y']:{beginAtZero:true,stacked:!!o.stack,title:{display:!!o.y,text:o.y},ticks:o.pct?{callback:v=>Math.round(v*100)+'%'}:{}},[o.h?'y':'x']:{stacked:!!o.stack,grid:{display:false}}}}}},
 // 大事記畫在每日圖上（改版、活動、段考、當機…）
 marks(days){const L=this.M.milestones;return {id:'marks',afterDatasetsDraw(c){if(!days||!L.length)return;const{ctx,chartArea:A,scales:{x}}=c;ctx.save();ctx.strokeStyle=DGREY();ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue('--ink2').trim();ctx.font='11px sans-serif';ctx.setLineDash([3,3]);let last=-99;for(const m of [...L].sort((a,b)=>a.d<b.d?-1:1)){const i=days.indexOf(m.d);if(i<0)continue;const X=x.getPixelForValue(i);ctx.beginPath();ctx.moveTo(X,A.top);ctx.lineTo(X,A.bottom);ctx.stroke();if(X-last>60){ctx.fillText(String(m.title||'').slice(0,8),Math.min(X+3,A.right-50),A.top+10);last=X}}ctx.restore()}}},
 // 舊版沒有這種紀錄：說還沒開始收集；新版有紀錄但沒人做過：說沒有資料
 none(a,b){return this.MD.range(a,b).some(d=>this.MD.rows(d).some(r=>r.rm))?'<p class="note">這段期間沒有資料。</p>':this.soon('遊戲新版上線後開始有。')},
 soon(t,what){return `<div class="dt-soon"><b>尚未開始收集</b><span>${t}</span>${what?`<small>${what}</small>`:''}</div>`},
 // 有權限看玩家的人才看得到暱稱，並留下查看紀錄；其他人只看到編號
 name(u){if(!Admin.canV('players'))return {v:u,h:'玩家 '+esc(u.slice(-5)),n:false};return {v:Admin.nameOf(u),h:`<a href="#players" data-pl="${esc(u)}">${esc(Admin.nameOf(u))}</a>`,n:false}},
 seen(k){if(Admin.canV('players')&&!this.mem.has(k)){this.mem.add(k);Admin.log('view',k,'看玩家名單')}},
 names(us,k,max=200){this.seen(k);return us.slice(0,max).map(u=>this.name(u))},
 csv(name,head,rows){const c=v=>{v=v&&typeof v==='object'&&'v'in v?v.v:v;v=String(v==null?'':v);if(/^[=+\-@]/.test(v)&&isNaN(v))v="'"+v;return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v},a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+[head,...rows].map(r=>r.map(c).join(',')).join('\n')],{type:'text/csv;charset=utf-8'}));a.download=`purrcozy-${name}-${this.lo}_${this.hi}.csv`;a.click();Admin.log('export',name,rows.length+' 列')},
 csvBtn(name,head,rows){const id='dt-b'+this.n++;this.q.push(()=>$(id).onclick=()=>this.csv(name,head,rows));return `<button id="${id}">下載 CSV</button>`},
 btn(label,fn,cls=''){const id='dt-b'+this.n++;this.q.push(()=>$(id).onclick=fn);return `<button id="${id}" class="${cls}">${label}</button>`},
 // 期間切成點：92 天內每天，超過就每週（週一開始）
 buckets(a,b){const D=this.MD.range(a,b);if(D.length<=92)return D.map(d=>({k:d,l:mmdd(d),days:[d]}));const m=new Map();for(const d of D){const k=SC.weekOf(d);(m.get(k)||m.set(k,[]).get(k)).push(d)}return [...m].map(([k,days])=>({k,l:mmdd(k)+' 週',days}))},
};

// ---------- 總覽 ----------
DT.PAGES.ov=function(M,a,b){const d=this.day,t=this.today(),R=x=>M.newOn(x),S1=x=>M.active(x),nm=mmdd(d)+'（'+wdz(d)+'）';
 const act=M.active(d),ae=M.active(d,M.eng),dau=this.vs(x=>M.active(x).dau,d),eng=this.vs(x=>{const n=M.active(x).dau;return n?M.active(x,M.eng).dau/n:null},d),reg=this.vs(x=>R(x).length,d);
 const regIn=R(d),room=regIn.filter(u=>{const s=this.users.get(u);return M.hist(u)[d]||s&&s.days>0}),rk=room.length,lm=[];for(const r of M.rows(d))if(r.lm)lm.push(r.lm/1000);const enter=SC.med(lm),w3=M.days3(d),w3p=M.days3(SC.addDay(d,-7)),fl=M.weekFlow(d),act7=[0,1,2,3,4,5,6].map(i=>S1(SC.addDay(d,-i)).dau),errU=M.count(d,d,r=>r.er&&Object.keys(r.er).length),min=SC.med(M.rows(d).filter(r=>r.ac).map(r=>r.ac)),S0=(this.days.get(d)||{}).sum||{};
 const dr=dau.a?(dau.v-dau.a)/dau.a:null,K=this.kpi.bind(this),wk=(v,f)=>f?fmt(v):`${fmt(v)}<small class="muted"> 未滿天數</small>`;
 const day=`<div class="kpis">`+K('新註冊',fmt(reg.v),reg.txt()+`・累積 ${fmt(M.total())}`,{tip:'當天建立帳號的人數。舊帳號還沒登入新版前，註冊日先用第一次出現的日子'})
  +K('註冊後進到房間',this.rt(rk,regIn.length),regIn.length?`${rk}／${regIn.length}・目標 95%`:'當天沒有新註冊',{c:regIn.length>=30?this.judge(rk/regIn.length,.95,.9):'',tip:'當天註冊的人裡，進到房間的比例'})
  +K('進房間秒數（中位數）',enter==null?'–':fmt(enter,1),`${lm.length} 人・目標 15 秒內`,{c:enter==null?'':this.judge(enter,15,20,false),tip:'從打開網頁到房間可以操作'})
  +K('DAU 當天上線',fmt(dau.v),dau.txt(),{c:dr==null||dau.a<10?'':dr>=0?'good':dr<=-.2?'bad':'warn',tip:'當天進過房間的不重複人數。比上週同一天少 20% 以上要查'})
  +K('有做英文 ÷ DAU',this.rt(ae.dau,act.dau),act.dau?`${fmt(ae.dau)}／${fmt(act.dau)}・${eng.txt(true)}`:'當天沒有人上線',{c:act.dau>=30?this.judge(ae.dau/act.dau,.6,.45):'',tip:'當天完成至少一回合英文的人 ÷ 當天上線的人。目標 60%，低於 45% 要查'})
  +K('每人主動分鐘（中位數）',min==null?'–':fmt(min,1),'畫面開著而且有在操作的時間')+K('同時在線：最高／平均',S0.pcu?`${fmt(S0.pcu)}／${fmt(S0.acu,1)}`:'–',S0.pcu?'':'新版上線後開始有')
  +K('遇到錯誤的人',fmt(errU.u),act.dau?`占上線 ${this.rt(errU.u,act.dau)}`:'',{c:errU.u?'warn':'good'})+'</div>';
 const now=(this.days.get(t)||{rows:[]}),cut=Date.now()-5*6e4;let on=new Set();for(const x of this.live.evts.values())if(x.t1>cut&&x.uid&&!x.test)on.add(x.uid);
 const tl=M.active(t),te=M.active(t,M.eng);
 const today=`<p class="why">今天到目前為止（還沒過完）：新註冊 <b>${R(t).length}</b>、上線 <b>${tl.dau}</b>、有做英文 <b>${te.dau}</b>、最近 5 分鐘有動作 <b>${on.size}</b>${S0?'':''}</p>`;
 const main=`<div class="kpis">`+K('每週學滿 3 天的人',fmt(w3.k),`占 WAU ${this.rt(w3.k,w3.n)}・上週 ${fmt(w3p.k)}`,{c:w3.k>w3p.k?'good':w3.k<w3p.k?'warn':'',tip:'主指標：最近 7 天有 3 天以上各完成至少一回合英文'})
  +K('WAU 最近 7 天',wk(act.wau,act.full.wau),`有做英文 ${fmt(ae.wau)}`)+K('DWAU 最近 14 天',wk(act.dwau,act.full.dwau),`有做英文 ${fmt(ae.dwau)}`,{tip:'最近 14 天上線過的不重複人數'})+K('MAU 最近 30 天',wk(act.mau,act.full.mau),`有做英文 ${fmt(ae.mau)}`)
  +K('快流失（DWAU − WAU）',act.full.dwau?fmt(act.dwau-act.wau):'–','上週來過、這週沒來，最值得召回')+K('WAU ÷ DWAU',act.full.dwau?this.rt(act.wau,act.dwau):'–','75% 以上健康，低於 60% 先修第二週',{c:act.full.dwau&&act.dwau>=30?this.judge(act.wau/act.dwau,.75,.6):''})
  +K('平均每週來幾天',act.full.wau&&act.wau?fmt(SC.sum(act7)/act.wau,1):'–','目標 2.5 天',{c:act.full.wau&&act.wau>=30?this.judge(SC.sum(act7)/act.wau,2.5,2):'',tip:'7 天的 DAU 加總 ÷ WAU'})
  +K('DAU ÷ MAU',act.full.mau?this.rt(SC.sum(act7)/7,act.mau):'–','分子用最近 7 天平均')+K('兩週以上沒來（MAU − DWAU）',act.full.mau?fmt(act.mau-act.dwau):'–','有大更新才通知')+'</div>';
 const L=M.regs(M.lo,b),ret=[1,3,7,14,30].map(n=>[n,M.retain(L.filter(x=>x.d>=SC.addDay(b,-60)),n),M.retain(L.filter(x=>x.d>=SC.addDay(b,-60)),n,M.eng)]),goal={1:[.4,.32],7:[.2,.14],14:[.14,.09],30:[.1,.06]};
 const rk2=`<div class="kpis">`+ret.map(([n,r,e])=>K('D'+n+' 留存',this.rt(r.k,r.n),r.n?`${r.k}／${r.n}・當天有做英文 ${this.rt(e.k,e.n)}${goal[n]?'・目標 '+Math.round(goal[n][0]*100)+'%':''}`:`還沒有人滿 ${n} 天`,{c:goal[n]&&r.n>=30?this.judge(r.k/r.n,...goal[n]):'',tip:`註冊後第 ${n} 天當天有來的人 ÷ 已經滿 ${n} 天的人（最近 60 天註冊）`})).join('')+'</div>';
 const bk=this.buckets(a,b),lb=bk.map(x=>x.l),last=x=>x.days[x.days.length-1],av=x=>x.days.map(k=>M.active(k));
 const c1=this.C(this.line(lb,[['上線（DAU）',bk.map(x=>+(SC.sum(av(x).map(y=>y.dau))/x.days.length).toFixed(1))],['有做英文',bk.map(x=>+(SC.sum(x.days.map(k=>M.active(k,M.eng).dau))/x.days.length).toFixed(1))]],{y:'人',days:bk.map(x=>x.k)}));
 const c2=this.C(this.bars(lb,[['新註冊',bk.map(x=>SC.sum(x.days.map(k=>R(k).length)))]],{y:'人'}),220);
 const fz=(x,k)=>{const z=M.active(last(x));return z.full[k]===false?null:z[k]},c3=this.C(this.line(lb,[['DAU',bk.map(x=>M.active(last(x)).dau)],['WAU',bk.map(x=>fz(x,'wau'))],['DWAU',bk.map(x=>fz(x,'dwau'))],['MAU',bk.map(x=>fz(x,'mau'))]],{y:'人'}));
 const wks=[];for(let i=7;i>=0;i--){const e=SC.addDay(d,-7*i);if(SC.addDay(e,-13)>=M.lo)wks.push([mmdd(SC.addDay(e,-6))+'–'+mmdd(e),M.weekFlow(e)])}
 const flow=wks.length?this.C(this.bars(wks.map(x=>x[0]),[['連續兩週都來',wks.map(x=>x[1].both)],['新註冊',wks.map(x=>x[1].fresh)],['回流',wks.map(x=>x[1].back)],['流失',wks.map(x=>-x[1].lost)]],{stack:true,y:'人'}))+`<p class="why">（新註冊＋回流）÷ 流失 ＝ <b>${fl.lost?fmt((fl.fresh+fl.back)/fl.lost,2):'–'}</b>。大於 1 才是成長；小於 1 先修留存，不加宣傳。</p>`:'<p class="note">要有 14 天資料才算得出來。</p>';
 const st=M.states(d),stT=this.T(['狀態','人數','占全部','意思'],Object.keys(N_ST).map(k=>[N_ST[k][0],st.n[k],this.rv(st.n[k],SC.sum(Object.values(st.n))),N_ST[k][1]]),{h:400});
 // 基本數字
 const U=M.regs('2000-01-01',b),cnt=f=>U.filter(f).length,us=x=>this.users.get(x.u)||{},never=cnt(x=>x.s&&!x.s.days&&!M.hist(x.u)[x.d]&&!Object.keys(M.hist(x.u)).length),noEn=cnt(x=>{const h=Object.values(M.hist(x.u));return h.length&&!(us(x).edays)&&!h.some(M.eng)}),wk0=SC.weekOf(d),mo0=d.slice(0,8)+'01';
 const V=new Set(),Vr=new Set();for(const k of M.range(a,b))for(const v of M.vis(k)){V.add(v.v);if(v.nw)Vr.add(v.v)}const dv={};for(const r of M.rows(d))if(r.d)dv[r.d[0]]=(dv[r.d[0]]||0)+1;const pw=M.rows(d).filter(r=>r.d&&r.d[3]).length,dvN=SC.sum(Object.values(dv)),ban=Object.values(Admin.ctrl||{}).filter(x=>x&&(x.banned||x.ban)).length;let ae0=[0,0,0,0];for(const r of M.rows(d))if(r.e)r.e.forEach((v,i)=>ae0[i]+=v);
 const tk=this.M.tickets,base=this.T(['類別','數字','數值','說明'],[['註冊','累積註冊',fmt(M.total()),`其中 ${fmt(M.est())} 人的註冊日是估計（舊帳號，登入新版後自動補正）`],['註冊','本週／本月新註冊',`${fmt(M.regs(wk0,d).length)}／${fmt(M.regs(mo0,d).length)}`,'週一開始'],
  ['註冊','註冊方式',`Google ${fmt(cnt(x=>x.how==='google'))}・Email ${fmt(cnt(x=>x.how==='email'))}・未知 ${fmt(cnt(x=>!x.how))}`,''],['註冊','身分',`滿 18 歲 ${fmt(cnt(x=>us(x).cwho==='adult'))}・家長同意 ${fmt(cnt(x=>us(x).cwho==='parent'))}・還沒同意 ${fmt(cnt(x=>!us(x).cwho))}`,'老師身分尚未開始收集'],
  ['註冊','訪客 → 註冊',V.size?`${fmt(V.size)} 位訪客，${fmt(Vr.size)} 位註冊（${this.rt(Vr.size,V.size)}）`:'新版上線後開始有','選定期間'],['註冊','註冊後沒進過房間',fmt(never),'可以主動聯絡，問卡在哪裡'],['註冊','進過房間，沒做過英文',fmt(noEn),'看「英文轉換」'],
  ['帳號','封停',Admin.canV('pctl')&&Admin.ctrl?fmt(ban):'沒有權限查看',''],['帳號','刪除','目前由客服受理','遊戲還沒有自助刪除'],['活躍','沉睡（30 天以上沒來）',fmt(st.n.asleep),`當天回來 ${fmt(st.n.back30)} 人`],
  ['使用','每人上線次數（中位數）',fmt(SC.med(M.rows(d).filter(r=>r.se).map(r=>r.se))),nm],['使用','裝置',dvN?Object.entries(dv).sort((x,y)=>y[1]-x[1]).map(([k,v])=>`${N_DEV[k]||k} ${this.rt(v,dvN)}`).join('・'):'新版上線後開始有',`從桌面圖示開啟 ${fmt(pw)} 人`],
  ['學習','英文回合／題數／答對率',`${fmt(ae0[1])}／${fmt(ae0[2])}／${ae0[2]?pct(ae0[3]/ae0[2]):'–'}`,nm+'，完成的回合'],['客服','新案件／未結案',Admin.canV('cs')?`${fmt(tk.filter(x=>SC.gday(x.open||0)===d).length)}／${fmt(tk.filter(x=>!x.done).length)}`:'沒有權限查看','在「客服」頁登記'],['收入','收入、付費人數、訂單、退款','尚未開始收集','開始收費後顯示']],{h:620});
 return this.sec(`${nm} 的數字`,'每天看 5 分鐘。綠＝達標，橘＝要注意，紅＝要處理',today+day)+this.sec('這一週','都是到這一天為止往前算的不重複人數',main)+this.sec('會不會回來','',rk2)
  +`<div class="grid2">${this.sec('每天上線與做英文的人','虛線是大事記',c1)}${this.sec('新註冊','',c2)}</div><div class="grid2">${this.sec('DAU、WAU、DWAU、MAU','天數還沒滿的不畫',c3)}${this.sec('每週人數從哪裡來','WAU ＝ 連續兩週都來 ＋ 新註冊 ＋ 回流；往下的是流失',flow)}</div>`
  +this.sec('玩家狀態','每位玩家只算一格',stT)+this.sec('基本數字','一律排除員工和測試帳號',base)+this.gates(M,b)+this.meeting(M,d)};

// 進下一階段的條件（自動判斷；不能自動判斷的由人勾）
DT.gates=function(M,b){const L=M.regs('2026-12-28',b),all=M.regs(M.lo,b),D=n=>M.retain(L.length?L:all,n),lm=[];M.each(SC.addDay(b,-6),b,r=>{if(r.lm)lm.push(r.lm/1000)});const en=SC.med(lm),T=(r,g)=>r.n<30?[null,`${r.n?this.rt(r.k,r.n):'還沒有人滿天數'}`]:[r.k/r.n>=g,`${pct(r.k/r.n)}（${r.k}／${r.n}）`];
 const rg=(L.length?L:all),room=rg.filter(x=>Object.keys(M.hist(x.u)).length||(x.s&&x.s.days)).length,lost=this.M.tickets.filter(x=>!x.done&&x.cat==='lost').length,cs=Admin.canV('cs');let e14=[0,0],w=[[0,0],[0,0]];for(let i=0;i<14;i++){const k=SC.addDay(b,-i),z=w[i<7?0:1];z[0]+=M.active(k,M.eng).dau;z[1]+=M.active(k).dau}let dl=[0,0];M.each(SC.addDay(b,-13),b,r=>{const x=(r.ek||{}).daily;if(x){dl[0]+=x[1];dl[1]+=x[0]}});
 const sla=this.sla?this.sla():null,c=this.conf.gates||{},J=(k,t)=>[c[k]?true:null,c[k]?`已確認（${esc(c[k])}）`:'要由人確認',k,t];
 const G=[['150 → 300 人（1/8）',[['沒有未解決的進度或金幣遺失',cs?[lost===0,lost?`還有 ${lost} 件`:'0 件']:[null,'要看客服頁']],['註冊後進房間 ≥ 90%',T({k:room,n:rg.length},.9)],['進房間中位數 ≤ 20 秒',en==null?[null,'新版上線後開始有']:[en<=20,fmt(en,1)+' 秒']],['D1 ≥ 32%',T(D(1),.32)],['必要的紀錄都查得到',[!!(this.live.evts.size||[...this.days.values()].some(x=>x.sum&&x.sum.ev)),'事件紀錄'+(this.live.evts.size?'有資料':'還沒有資料')]],['家長同意流程可用',[[...this.users.values()].some(u=>u.cwho==='parent')||null,`家長同意 ${[...this.users.values()].filter(u=>u.cwho==='parent').length} 人`]]]],
  ['公開推廣（建議 2/25 後決定）',[['D1 ≥ 40%',T(D(1),.4)],['D7 ≥ 20%',T(D(7),.2)],['D14 ≥ 14%',T(D(14),.14)],['D30 ≥ 10%',T(D(30),.1)],['做英文 ÷ DAU ≥ 60%，連續 2 週',w[1][1]<30?[null,'資料不足']:[w.every(x=>x[1]&&x[0]/x[1]>=.6),w.map(x=>x[1]?pct(x[0]/x[1]):'–').reverse().join(' → ')]],['每日單字完成率 ≥ 85%',T({k:dl[0],n:dl[1]},.85)],['進房間中位數 ≤ 15 秒',en==null?[null,'新版上線後開始有']:[en<=15,fmt(en,1)+' 秒']],['客服一個工作天內回覆 ≥ 90%',sla&&sla.n>=10?[sla.k/sla.n>=.9,`${pct(sla.k/sla.n)}（${sla.k}／${sla.n}）`]:[null,'案件不足 10 件']],['每個來源都追得到 D7',J('src')]]],
  ['開始收費',[['公開後註冊滿 30 天的人 ≥ 1,000',[D(30).n>=1000,fmt(D(30).n)+' 人']],['D30 ≥ 10%',T(D(30),.1)],['看過成果的家長 ≥ 100 位',[null,'尚未開始收集']],['對帳、退款、發貨測試通過',J('pay')],['未成年與個資項目全部完成',J('law')]]]];
 const h=G.map(([t,R])=>{const ok=R.filter(x=>x[1][0]===true).length;return `<h3>${t}<span class="tag">${ok}／${R.length} 達成</span></h3><ul class="dt-gate">${R.map(([n,[s,v,k]])=>`<li class="${s===true?'ok':s===false?'no':'na'}"><i>${s===true?'✓':s===false?'✗':'–'}</i><span>${n}</span><b>${v}</b>${k&&Admin.canE('plan')?this.btn(s?'取消':'確認完成',()=>this.setGate(k,!s)):''}</li>`).join('')}</ul>`}).join('');
 return this.sec('進下一階段的條件','全部打勾才往下走。人數不到 30 不判斷',h,L.length?'只算 12/28 開放測試後註冊的人。':'12/28 開放測試前先用現有玩家試算。')};
DT.setGate=async function(k,on){try{const {F,db}=await firebase(),g=Object.assign({},this.conf.gates);if(on)g[k]=Admin.me.email.split('@')[0]+' '+mmdd(this.today());else delete g[k];await F.setDoc(F.doc(db,'milestones','_conf'),{d:'',kind:'conf',title:'',note:JSON.stringify(g).slice(0,1000),by:Admin.me.email,at:F.serverTimestamp()});this.conf.gates=g;Admin.log('plan.gate',k,on?'確認':'取消');this.render()}catch(e){alert('儲存失敗：'+(e.code||e.message))}};
// 週會：一段可以直接貼出去的文字
DT.meeting=function(M,d){const a=SC.addDay(d,-6),w=M.days3(d),p=M.days3(SC.addDay(d,-7)),L=M.leads(a,d),T=L.list.filter(x=>!x.few&&x.gain>0)[0],st=M.stages(a,d).n,tot=SC.sum(st),nm=['沒看到入口','看到沒點','點了沒做','做一半'],i=[0,1,2,3].sort((x,y)=>st[y]-st[x])[0],act=M.active(d);
 const txt=[`【週會】${mmdd(a)}–${mmdd(d)}`,`每週學滿 3 天：${w.k} 人（上週 ${p.k} 人），WAU ${act.wau} 人`,`最大漏洞：${tot-st[4]>0?`${nm[i]}，${st[i]} 人日（共 ${tot} 人日）`:'資料不足'}`,`下週加強：${T?`${dn(N_ACT,T.k)}之後（${T.n} 人日，轉換率 ${pct(T.rate)}，平均 ${pct(L.avg)}；${T.sawRate<.5?'多數人沒看到入口，先補曝光':'看到但不點，換說法'}）`:'資料不足 30 人日，先不決定'}`,'負責人／上線日：','兩週後怎樣算成功：'].join('\n');
 return this.sec('週會用','每週一開會時直接貼上，最後兩行由開會的人填',`<pre class="dt-pre">${esc(txt)}</pre>${this.btn('複製',()=>navigator.clipboard.writeText(txt))}`)};

// ---------- 留存 ----------
DT.PAGES.retain=function(M,a,b){const L=M.regs(a,b),N=[1,3,7,14,30,60,90],t=this.today();
 const cv=(f)=>N.map(n=>M.retain(L,n,f)),on=cv(),en=cv(M.eng),pts=[];for(let n=1;n<=Math.min(60,SC.diff(M.lo,t));n++){const r=M.retain(L,n),e=M.retain(L,n,M.eng);pts.push([n,r,e])}const P2=pts.filter(x=>x[1].n>=5);
 const ret=this.T(['天數','上線','有做英文','滿天數的人','目標'],N.map((n,i)=>['D'+n,this.rv(on[i].k,on[i].n),this.rv(en[i].k,en[i].n),on[i].n,{1:'40%',7:'20%',14:'14%',30:'10%'}[n]||'']));
 const wn=[[7,13],[14,20],[28,34]].map(([x,y])=>{const r=M.retainRange(L,x,y),e=M.retainRange(L,x,y,M.eng);return [`第 ${x}–${y} 天任一天來過`,this.rv(r.k,r.n),this.rv(e.k,e.n),r.n]}),ro=[7,14,30].map(n=>{const r=M.rolling(L,n);return [`第 ${n} 天或之後還來過`,this.rv(r.k,r.n),'',r.n]});
 const seg=[[1,7],[7,14],[14,30]].map(([x,y])=>{const z=L.filter(p=>M.hist(p.u)[SC.addDay(p.d,x)]),r=M.retain(z,y);return [`D${x} 留下的人，D${y} 還在`,this.rv(r.k,r.n),'',r.n]});
 const cur=M.curr(this.day),wkN=n=>{let k=0,b2=M.setOf(this.day,7);for(const u of b2){let ok=true;for(let i=0;i<n;i++){let hit=false;for(let j=0;j<7;j++)if(M.hist(u)[SC.addDay(this.day,-7*i-j)])hit=true;if(!hit)ok=false}if(ok)k++}return [k,b2.size]};
 const more=[...wn,...ro,...seg,['現役留存率：昨天的老玩家今天還來',this.rv(cur.k,cur.n),'',cur.n],...[2,4,8].filter(n=>SC.addDay(this.day,-7*n+1)>=M.lo).map(n=>{const x=wkN(n);return [`連續 ${n} 週都來（占 WAU）`,this.rv(...x),'',x[1]]})];
 // 依註冊週
 const W=new Map();for(const x of L){const k=SC.weekOf(x.d);(W.get(k)||W.set(k,[]).get(k)).push(x)}const heat=[...W].sort().map(([k,z])=>[mmdd(k)+' 週',z.length,...N.map(n=>{const r=M.retain(z,n);return r.n?{v:r.k/r.n,h:`<span class="dt-heat" style="--p:${Math.round(Math.min(1,r.k/r.n*1.6)*70)}%">${r.n<30?r.k+'／'+r.n:pct(r.k/r.n)}</span>`}:{v:-1,h:'<span class="muted">未滿</span>'}})]);
 const by=(name,f)=>{const m=new Map();for(const x of L){const k=f(x);(m.get(k)||m.set(k,[]).get(k)).push(x)}return this.T([name,'註冊',...[1,7,14,30].map(n=>'D'+n),'每週學滿 3 天'],[...m].sort((x,y)=>y[1].length-x[1].length).map(([k,z])=>{const w=new Set(z.map(x=>x.u));let n3=0;for(const u of w){let c=0;for(let i=0;i<7;i++){const r=M.hist(u)[SC.addDay(this.day,-i)];if(r&&M.eng(r))c++}if(c>=3)n3++}return [k,z.length,...[1,7,14,30].map(n=>{const r=M.retain(z,n);return this.rv(r.k,r.n)}),this.rv(n3,z.length)]}),{h:320})};
 const lr=x=>{const h=M.hist(x.u),k=Object.keys(h).sort().pop();return k?h[k]:{}},gb=g=>!g?'不知道':g<=2?'小一、小二':g<=6?'小三到小六':g<=9?'國中':'高中';
 // 新手漏斗：只算新版之後註冊、有開分享的人
 const Q=L.filter(x=>x.s&&!x.s.old&&x.s.ms&&Object.keys(x.s.ms).length),H=36e5,ms=(x,k)=>x.s.ms[k]?x.s.ms[k]-x.s.reg:null,within=(k,h)=>Q.filter(x=>{const v=ms(x,k);return v!=null&&(!h||v<=h*H)}).length,E3=Q.filter(x=>{let c=0;for(let i=0;i<3;i++){const r=M.hist(x.u)[SC.addDay(x.d,i)];if(r&&r.e)c+=r.e[1]}return c>=3}).length,mt=k=>{const v=Q.map(x=>ms(x,k)).filter(x=>x!=null);return v.length?SC.med(v)/6e4:null},mf=m=>m==null?'–':m<120?fmt(m,1)+' 分':m<2880?fmt(m/60,1)+' 小時':fmt(m/1440,1)+' 天';
 const F0=[['進到房間','room','修載入'],['程度測驗：開始','pl_start','縮短或先跳過'],['程度測驗：做完','pl_done','縮短或先跳過'],['第一次英文：開始','eng_start','降第一回合難度'],['第一次英文：完成','eng_done','降第一回合難度'],['第一件家具：買','buy','給得更早'],['第一件家具：擺出','place','給得更早'],['第一次照顧貓','care','讓貓先開口'],['隔天回來','day2','離開前預告明天的目標'],['加第一位好友','friend','有關就提早引導']];
 const fun=Q.length?this.T(['步驟','人數','占註冊','註冊後多久（中位數）','掉太多時'],[['註冊',Q.length,this.rv(Q.length,Q.length),'',''],...F0.map(([n,k,w])=>[n,within(k),this.rv(within(k),Q.length),{v:mt(k)??-1,h:mf(mt(k))},w]),['3 天內完成 3 次英文',E3,this.rv(E3,Q.length),'','調連續獎勵'],['新手啟用：24 小時內完成第一次英文',within('eng_done',24),this.rv(within('eng_done',24),Q.length),'','']],{h:520})+`<p class="why">程度測驗選「晚點再做」的有 ${within('pl_later')} 人。</p>`:this.soon('新版上線後註冊的玩家才有這些步驟。');
 // 第一次上線待了多久、最後在做什麼
 const F1=L.map(x=>[x,M.hist(x.u)[x.d]]).filter(x=>x[1]&&x[1].rm),st=F1.length?[1,3,5,10].map(m=>[`第 ${m} 分鐘還在`,this.rv(F1.filter(x=>x[1].on>=m).length,F1.length)]):[],gone=F1.filter(([x])=>SC.diff(x.d,t)>=1&&!M.hist(x.u)[SC.addDay(x.d,1)]),lastA={};for(const [,r] of gone){const k=r.la||'room';lastA[k]=(lastA[k]||0)+1}
 const fd=F1.length?`<div class="grid2">${this.T(['第一天','比例'],st)}${this.T(['隔天沒回來的人，第一天最後在做','人數'],Object.entries(lastA).sort((x,y)=>y[1]-x[1]).map(([k,v])=>[dn(N_ACT,k),v]))}</div>`:this.soon('新版上線後開始有。');
 // 留下來的行為：第一週做過什麼，D14 有沒有留
 const G=L.filter(x=>SC.addDay(x.d,14)<=t&&this.days.has(SC.addDay(x.d,14))),wk=(x,f)=>{for(let i=0;i<7;i++){const r=M.hist(x.u)[SC.addDay(x.d,i)];if(r&&f(r))return true}return false},ed=x=>{let c=0;for(let i=0;i<7;i++){const r=M.hist(x.u)[SC.addDay(x.d,i)];if(r&&M.eng(r))c++}return c},BH=[['做英文 3 天以上',x=>ed(x)>=3],['做過英文',x=>ed(x)>=1],['擺過家具',x=>wk(x,r=>r.pl||r.a&&r.a.decor)],['照顧過寵物',x=>wk(x,r=>r.a&&r.a.pet)],['玩過小遊戲',x=>wk(x,r=>r.gm)],['拜訪過好友',x=>wk(x,r=>r.so&&r.so.visit&&r.so.visit[0])],['有好友或拼團',x=>wk(x,r=>r.so&&(r.so.friend_yes||r.so.team_join||r.so.team_new))],['參加挑戰賽',x=>wk(x,r=>r.ct)],['遇到錯誤',x=>wk(x,r=>r.er)],['每天任務全部做完過',x=>wk(x,r=>r.ta)]];
 const kp=G.length?this.T(['第一週','有做的人：D14','沒做的人：D14','差距'],BH.map(([n,f])=>{const y=G.filter(f),z=G.filter(x=>!f(x)),r=M.retain(y,14),s=M.retain(z,14),df=r.n&&s.n?r.k/r.n-s.k/s.n:null;return [n,this.rv(r.k,r.n),this.rv(s.k,s.n),{v:df??-9,h:df==null?'–':(r.n<30||s.n<30?`<span class="muted">${(df*100).toFixed(0)} 點，人太少</span>`:(df>0?'+':'')+(df*100).toFixed(0)+' 點')}]})):'<p class="note">還沒有人註冊滿 14 天。</p>';
 // 每週來幾天、累積天數、玩家類型
 const vd=[7,14,28].filter(n=>SC.addDay(this.day,-n+1)>=M.lo).map(n=>[n,M.visitDays(this.day,n)]),v7=vd[0]?this.C(this.bars(['1 天','2 天','3 天','4 天','5 天','6 天','7 天'],[['人數',vd[0][1].slice(1)]],{y:'人'}),220):'',cum=[30,90].map(n=>{const z=L.filter(x=>SC.addDay(x.d,n)<=t&&x.d>=M.lo);if(!z.length)return [`註冊後 ${n} 天平均活躍幾天`,'還沒有人滿天數'];return [`註冊後 ${n} 天平均活躍幾天`,fmt(SC.sum(z.map(x=>Object.keys(M.hist(x.u)).filter(k=>SC.diff(x.d,k)<n).length))/z.length,1)+` 天（${z.length} 人）`]});
 const TY=[['學習',r=>r.em||0],['佈置',r=>((r.a||{}).decor||[0,0])[1]/60+((r.a||{}).shop||[0,0])[1]/60],['養貓',r=>((r.a||{}).pet||[0,0])[1]/60+((r.a||{}).train||[0,0])[1]/60],['小遊戲',r=>((r.a||{}).mini||[0,0])[1]/60+((r.a||{}).furn||[0,0])[1]/60],['陪伴',r=>Math.max(r.mu||0,r.fo||0)/2],['社交',r=>['visit','team'].reduce((s,k)=>s+((r.a||{})[k]||[0,0])[1]/60,0)]],ty=new Map();
 for(const u of M.setOf(b,Math.min(30,SC.diff(a,b)+1))){const s=TY.map(()=>0);let e=0,n=0;for(const [k,r] of Object.entries(M.hist(u)))if(k>=a&&k<=b){TY.forEach((z,i)=>s[i]+=z[1](r));n++;if(M.eng(r))e++}const m=Math.max(...s),k=m<1?'看看就走':TY[s.indexOf(m)][0],x=ty.get(k)||ty.set(k,{u:[],e:0,n:0}).get(k);x.u.push(u);x.e+=e;x.n+=n}
 const all=[...M.setOf(b,Math.min(30,SC.diff(a,b)+1))].length,tyT=this.T(['類型','人數','占比','D14','有做英文的日子'],[...ty].sort((x,y)=>y[1].u.length-x[1].u.length).map(([k,x])=>{const r=M.retain(x.u.map(u=>({u,d:(M.reg(u)||{}).d})).filter(x=>x.d),14);return [k,x.u.length,this.rv(x.u.length,all),this.rv(r.k,r.n),this.rv(x.e,x.n,'人日')]}));
 // 要召回的人：平常每週來 3 天以上，連續 3 天沒來
 const call=[];for(const u of M.setOf(SC.addDay(this.day,-3),14)){const h=M.hist(u);if([0,1,2].some(i=>h[SC.addDay(this.day,-i)]))continue;let c=0;for(let i=3;i<17;i++)if(h[SC.addDay(this.day,-i)])c++;if(c>=6)call.push([u,c,Object.keys(h).filter(k=>k<=this.day).sort().pop()])}call.sort((x,y)=>y[1]-x[1]);
 const cn=call.length?this.names(call.map(x=>x[0]),'retain'):[],cr=call.slice(0,200).map((x,i)=>{const r=M.hist(x[0])[x[2]];return [cn[i],x[1],x[2],dn(N_ACT,r.la||''),M.eng(r)?'有':'沒有']}),ch=['玩家','前 14 天來幾天','最後上線','最後在做','那天有做英文'];
 return this.sec('留存','第 N 天當天進過房間 ÷ 已經滿 N 天的註冊人數。以選定期間註冊的人計算',`<div class="grid2">${P2.length?this.C(this.line(P2.map(x=>'D'+x[0]),[['上線',P2.map(x=>x[1].k/x[1].n)],['有做英文',P2.map(x=>x[2].k/x[2].n)]],{pct:true,marks:false,tt:{label:c=>`${c.dataset.label} ${pct(c.parsed.y)}（${P2[c.dataIndex][c.datasetIndex+1].k}／${P2[c.dataIndex][1].n}）`}})):'<p class="note">註冊的人還沒滿 1 天，或不到 5 人。</p>'}${ret}</div>`)
  +this.sec('依註冊週','不到 30 人寫幾人中的幾人',this.T(['註冊週','註冊',...N.map(n=>'D'+n)],heat))+this.sec('其他算法','避免把只在假日玩的人當成流失',this.T(['算法','上線','有做英文','分母人數'],more,{h:520}))
  +this.sec('依來源','',by('來源',x=>dn(N_SRC,(x.s&&x.s.src)||'')))+this.sec('依年級','',by('年級',x=>gb((x.s&&x.s.grade)||lr(x).gr)))+this.sec('自己加入／整班加入','老師要求才來，不等於喜歡',by('加入方式',x=>this.grpOf(x.u,lr(x))||(Admin.reg&&Admin.reg[x.u])?'整班或後台建立':'自己加入'))+this.sec('依裝置','',by('裝置',x=>{const r=lr(x);return r.d?N_DEV[r.d[0]]||r.d[0]:'不知道'}))
  +this.sec('新手前 7 天','人掉最多的一步先修',fun)+this.sec('第一次上線','',fd)+this.sec('留下來的人，第一週做了什麼','只代表有關係，不代表是原因；要用 A/B 測試確認',kp)
  +`<div class="grid2">${this.sec('最近 7 天來幾天','',v7||'<p class="note">資料不足 7 天。</p>',cum.map(x=>x.join('：')).join('；'))}${this.sec('玩家類型','依花最多時間的事分類',tyT)}</div>`
  +this.sec('該召回的人','平常每週來 3 天以上，連續 3 天沒來',(cr.length?this.csvBtn('召回名單',ch,cr):'')+this.T(ch,cr,{empty:'目前沒有。'})+this.soon('遊戲還沒有推播。有了之後這裡顯示：送出 → 送達 → 點開 → 回來 → 之後 7 天再來 2 天以上，並和沒收到的人比較。','事件：push_send、push_open'))};

// ---------- 英文轉換 ----------
DT.PAGES.conv=function(M,a,b){const st=M.stages(a,b),tot=SC.sum(st.n),nm=['沒看到入口','看到沒點','點了沒做','做一半','完成'],fix=['位置、時機','文字、圖示、獎勵，要和他正在做的事有關','載入、說明、步驟','題數、難度、連錯保護','—'],who=['企劃、美術','企劃','開發','教學內容',''],lk=[0,1,2,3].sort((x,y)=>st.n[y]-st.n[x])[0];
 const hasEv=M.range(a,b).some(d=>M.rows(d).some(r=>r.rm)),none=hasEv?'<p class="note">這段期間沒有資料。</p>':this.soon('遊戲新版上線後開始有。之前的紀錄只知道有沒有做英文，不知道看到什麼入口、先做了什麼。');
 const c2=tot?`<div class="grid2">${this.C(this.bars(nm,[['人日',st.n,nm.map((_,i)=>i===4?DC()[0]:DGREY())]],{h:true,y:'人日'}))}${this.T(['走到最遠','人日','占比','改什麼','負責'],nm.map((n,i)=>[n,st.n[i],this.rv(st.n[i],tot,'人日'),fix[i],who[i]]))}</div>${hasEv&&tot-st.n[4]>0?`<p class="why">最大的漏洞是<b>${nm[lk]}</b>（${st.n[lk]} 人日），先改：${fix[lk]}。</p>`:''}`:'<p class="note">這段期間沒有資料。</p>';
 const lead=(key,map,ttl)=>{const L=M.leads(a,b,key);if(!L.list.length)return none;const top=L.list.filter(x=>!x.few&&x.gain>0),rows=L.list.map(x=>{const i=top.indexOf(x),j=x.few?'人太少，再收一週':x.shaky?'1 分鐘和 10 分鐘的結果差很多，先不下結論':i===0?(x.sawRate<.5?'<b>先做：沒看到入口，補曝光</b>':'<b>先做：看到但不點，換說法</b>'):i>0?(x.sawRate<.5?'補曝光':'換說法'):x.n<L.n/L.list.length?'很有效，讓更多人遇到':'有效，保留';return [dn(map,x.k),x.n,{v:x.sawRate,h:pct(x.sawRate)},x.c,{v:x.rate,h:x.few?`<span class="muted">${x.n} 中 ${x.c}</span>`:pct(x.rate)},{v:x.rate1,h:pct(x.rate1)},{v:x.rate10,h:pct(x.rate10)},{v:x.gain,h:x.few?'不判斷':x.gain?'約 '+fmt(x.gain):'–'},{v:i<0?99:i,h:j,n:false}]}),H=[ttl,'人日','看到入口','接著做英文','轉換率','1 分鐘內','10 分鐘內','拉到平均可多','判斷'];
  return `<p class="why">平均轉換率 <b>${pct(L.avg)}</b>（${fmt(L.c)}／${fmt(L.n)} 人日）。${key==='b'?`當天第一次英文共 ${fmt(L.first)} 人日，其中 ${fmt(L.direct)} 是進房間後直接去做。`:''}</p>${this.T(H,rows)}${this.csvBtn(key==='b'?'做什麼之後做英文':'觸發',H,rows)}`};
 const ent=pos=>{const E=M.entries(a,b,pos);if(!E.length)return none;const f=k=>pos?`${dn(N_EN,k.split('|')[0])}・${dn(N_POS,k.split('|')[1])}`:dn(N_EN,k),H=['入口','看到（人日）','點','答第一題','完成','看到 → 完成','隔天再做','看到後 1 分鐘內離開'],R=E.map(x=>[f(x.k),x.show,this.rv(x.click,x.show,'人日'),this.rv(x.ans,x.click,'人日'),this.rv(x.done,x.ans,'人日'),this.rv(x.done,x.show,'人日'),this.rv(x.nx,x.nxN,'人日'),this.rv(x.leave,x.show,'人日')]);return this.T(H,R,{h:pos?520:460})+this.csvBtn('英文入口',H,R)};
 // C1 不做英文時在做什麼
 const A={},AE={},A0={};let dE=0,d0=0,q1=0,pd=0,idle=0;M.each(a,b,r=>{if(r.ns)return;pd++;const e=M.eng(r);e?dE++:d0++;if(r.q1)q1++;idle+=Math.max(0,(r.on||0)-(r.ac||0));for(const k in r.a||{}){const x=A[k]||(A[k]={n:0,s:0,d:0,done:0});x.n++;x.s+=r.a[k][1];x.done+=r.a[k][2]?1:0;const z=e?AE:A0;z[k]=(z[k]||0)+r.a[k][1]/60}});
 const ks=Object.keys(A).filter(k=>k!=='english').sort((x,y)=>A[y].s-A[x].s),act=ks.length?`<div class="grid2">${this.C(this.bars(ks.map(k=>dn(N_ACT,k)),[['有做英文的日子',ks.map(k=>dE?+((AE[k]||0)/dE).toFixed(2):0)],['沒做英文的日子',ks.map(k=>d0?+((A0[k]||0)/d0).toFixed(2):0)]],{h:true,y:'每人每天主動分鐘'}),Math.max(260,ks.length*34))}${this.T(['在做什麼','人日','占上線','每次有做的人平均分鐘','有結果的比例'],ks.map(k=>[dn(N_ACT,k),A[k].n,this.rv(A[k].n,pd,'人日'),{v:A[k].s/A[k].n/60,h:fmt(A[k].s/A[k].n/60,1)},this.rv(A[k].done,A[k].n,'人日')]))}</div><p class="why">開著沒動平均每人每天 ${fmt(idle/pd,1)} 分鐘，不算在上面。進來 1 分鐘內離開的有 ${this.rt(q1,pd,'人日')}，先當成載入或目標不清楚處理。</p>`:'<p class="note">這段期間沒有資料。</p>';
 const cnt=f=>{const o={};M.each(a,b,r=>{const k=f(r);if(k)o[k]=(o[k]||0)+1});const T=SC.sum(Object.values(o));return Object.entries(o).sort((x,y)=>y[1]-x[1]).slice(0,12).map(([k,v])=>[dn(N_ACT,k),v,this.rv(v,T,'人日')])},fa=cnt(r=>r.fa),la=cnt(r=>r.la),pa={};M.each(a,b,r=>{if(r.p&&r.p.length>1){const k=r.p.filter(x=>x!=='room').slice(0,4).map(x=>dn(N_ACT,x)).join(' → ');if(k)pa[k]=(pa[k]||0)+1}});
 const af={};M.each(a,b,r=>{for(const k in r.af||{})af[k]=(af[k]||0)+r.af[k]});const afT=SC.sum(Object.values(af));
 // 要不要管他：常做和很少做的人的 D14
 const L=M.regs(M.lo,b),sh=u=>{const h=Object.values(M.hist(u)).filter(r=>!r.ns);return h.length>=1?h.filter(M.eng).length/h.length:null},g3=[['常做英文（一半以上的日子）',x=>x>=.5],['偶爾做',x=>x>0&&x<.5],['都沒做',x=>x===0]].map(([n,f])=>{const z=L.filter(x=>{const s=sh(x.u);return s!=null&&f(s)}),c=[7,14,30].map(k=>{const r=M.retain(z,k);return this.rv(r.k,r.n)});return [n,z.length,...c]});
 // 主動還是被推
 const eo={};let ea=0;M.each(a,b,r=>{for(const k in r.eo||{}){eo[k]=(eo[k]||0)+r.eo[k][0];ea+=r.eo[k][0]}});const self=Object.keys(eo).filter(k=>['learn_menu','learn','practice','daily','again','words'].includes(k)).reduce((s,k)=>s+eo[k],0);
 return this.sec('沒做英文，卡在哪','每位當天上線的玩家只算一格，取走到最遠的那格',c2,st.skip?`另有 ${fmt(st.skip)} 人日沒有紀錄可以判斷（關閉分享，或舊紀錄），沒有算進來。`:'')
  +this.sec('做了什麼，才去做英文','只看當天第一次英文。轉換率＝做完這件事後 3 分鐘內開始答題的人日 ÷ 做過這件事的人日；排序＝人日 ×（平均 − 這件事的轉換率）',lead('b',N_ACT,'做完這件事'),'每週用這張表決定下週加強哪裡：最上面的先做，一次只改一處，跑滿兩週。')
  +this.sec('什麼情況會推動他去做英文','觸發後 3 分鐘內開始答題的比例',lead('tg',N_TRIG,'遇到'))+this.sec('每個英文入口','人日；同一人同一天算一次',ent(false))+this.sec('入口 × 位置','同一個入口放在不同地方的差別',ent(true))
  +this.sec('玩的時候在做什麼','有做英文和沒做英文的日子分開看',act)
  +`<div class="grid2">${this.sec('上線後第一件事','',this.T(['第一件事','人日','占比'],fa))}${this.sec('離開前最後一件事','',this.T(['最後一件事','人日','占比'],la))}</div><div class="grid2">${this.sec('最常見的路徑','每天第一次上線的前幾步',this.T(['路徑','人日'],Object.entries(pa).sort((x,y)=>y[1]-x[1]).slice(0,20)))}${this.sec('做完英文之後','離開太多，就在領獎後直接給下一個目標',this.T(['接著','次數','占比'],Object.entries(af).sort((x,y)=>y[1]-x[1]).map(([k,v])=>[dn(N_ACT,k),v,this.rv(v,afT,'次')])))}</div>`
  +`<div class="grid2">${this.sec('不做英文的人，要不要管他','不做也留得住：溫和邀請。不做就留不住：先修好玩，再談英文',this.T(['玩家','人數','D7','D14','D30'],g3))}${this.sec('自己想做，還是被推去做','自主學習比例＝從學習選單、自由練習等主動開始的回合 ÷ 全部',ea?`<div class="kpis">${this.kpi('自主學習比例',this.rt(self,ea,'回合'),`${fmt(self)}／${fmt(ea)} 回合`)}</div>`+this.T(['從哪裡開始','回合','占比'],Object.entries(eo).sort((x,y)=>y[1]-x[1]).map(([k,v])=>[dn(N_EN,k),v,this.rv(v,ea,'回合')])):none)}</div>`};
