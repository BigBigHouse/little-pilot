const $ = id => document.getElementById(id);
const statusText = {active:'进行中',submitted:'等家长确认',approved:'已完成',done:'已完成',owed:'待兑现',redeemed:'已兑现',skipped:'已跳过'};
const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const icon = kind => '<svg aria-hidden="true"><use href="/flight/art.svg#'+(kind.startsWith('back')?'back':kind)+'"/></svg>';
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
let game, busy=false, pin='', audio, offset=0, toastTimer, screen='', shown=null;
const modal=$('modal');
const active = () => game.turns.find(turn=>turn.status==='active');
const reward = turn => ['cash','item'].includes(turn.item.mode);
const earned = turn => ['done','approved'].includes(turn.status)?turn.item.stars:0;
const tone = item => ({task:'read',cash:'one',item:'five',challenge:'push',back:'back2',star:'star',port:'port'})[item.mode];

function play(...notes) {
  if ($('sound').ariaPressed==='false' || !window.AudioContext) return;
  try {
    audio ??= new AudioContext();
    if (audio.state==='suspended') audio.resume().catch(()=>{});
    notes.forEach((note,i)=>{
      const sound=audio.createOscillator(), volume=audio.createGain();
      const start=audio.currentTime+i*.11;
      sound.frequency.value=note;
      volume.gain.setValueAtTime(.06,start);
      volume.gain.exponentialRampToValueAtTime(.0001,start+.23);
      sound.connect(volume).connect(audio.destination);
      sound.start(start);
      sound.stop(start+.25);
    });
  } catch {}
}

function celebrate() {
  play(523,659,784,1047);
  if(reduced.matches) return;
  for(let i=0;i<36;i++) {
    const piece=document.createElement('i');
    piece.className='paper';
    piece.style.background=['#ffb81f','#ff6332','#34dbbe','#3687ff'][i%4];
    modal.append(piece);
    const x=Math.random()*94-47;
    piece.animate([
      {transform:'scale(.2)'},
      {transform:'translate('+x+'vw,-24vh) rotate(230deg)',offset:.38},
      {transform:'translate('+x+'vw,56vh) rotate(670deg)',opacity:0}
    ],{duration:1100+Math.random()*450}).onfinish=()=>piece.remove();
  }
}

function notify(text) {
  clearTimeout(toastTimer);
  (modal.open?modal:document.body).append($('toast'));
  $('toast').textContent=text;
  $('toast').hidden=false;
  toastTimer=setTimeout(()=>$('toast').hidden=true,3000);
}

async function request(payload, url='/api/flight') {
  const desktop=window.webkit?.messageHandlers?.littlePilot;
  if(desktop || window.pilotRequest){
    const message={url,payload:payload??null};
    const data=await (desktop?desktop.postMessage(message):window.pilotRequest(message));
    if(data.error) throw Error(data.error);
    return data;
  }
  const response=await fetch(url,payload ? {
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)
  } : {cache:'no-store'});
  const data=await response.json();
  if(!response.ok) throw Error(data.error || '暂时无法连接，请再试一次。');
  return data;
}

function sync(data) {
  game=data;
  offset=game.now*1000-Date.now();
}

async function locked(action) {
  if(busy) return;
  busy=true;
  document.querySelectorAll('button').forEach(button=>button.disabled=true);
  try {
    await action();
  } catch(error) {
    try { sync(await request()); } catch {}
    if(screen!=='login') modal.close();
    notify(error.message||String(error));
  } finally {
    busy=false;
    document.querySelectorAll('button').forEach(button=>button.disabled=false);
    if(game) render();
    else {
      $('message').textContent='连接失败，请检查本地服务。';
      $('roll').textContent='重新连接';
    }
  }
}

const faces = [
  [0,0,[5]], [0,90,[1,9]], [-90,0,[1,5,9]],
  [90,0,[1,3,7,9]], [0,-90,[1,3,5,7,9]], [0,180,[1,3,4,6,7,9]]
];
faces.forEach(([x,y,dots])=>{
  const face=document.createElement('div');
  face.className='face';
  face.style.transform='rotateX('+x+'deg) rotateY('+y+'deg) translateZ(calc(var(--d) / 2 - 1px))';
  face.innerHTML=dots.map(n=>'<i style="grid-area:'+Math.ceil(n/3)+'/'+((n-1)%3+1)+'"></i>').join('');
  $('cube').append(face);
});
function dice(value, spin=false) {
  const [x,y]=faces[value-1];
  const cube=$('cube');
  const target='rotateX(-15deg) rotateY(-23deg) rotateY('+(-y)+'deg) rotateX('+(-x)+'deg)';
  const from=cube.style.transform||'rotateX(-15deg) rotateY(-23deg)';
  cube.style.transform=target;
  $('die').setAttribute('aria-label','骰子 '+value+' 点');
  if(spin&&!reduced.matches) {
    cube.animate([{transform:from},{transform:'rotateX(740deg) rotateY(1080deg) '+target}],{duration:1500,easing:'cubic-bezier(.2,.55,.32,1)'});
    $('die').animate([{transform:'none'},{transform:'translateY(-14%) scale(1.06)'},{transform:'none'}],{duration:1500});
  }
}

function point(n) {
  const [x,y]=n<7?[n,0]:n<13?[6,n-6]:n<19?[18-n,6]:[0,24-n];
  return [8.2+x*13.93,8+y*13.93];
}

function makeBoard(){
  document.querySelectorAll('#board .tile').forEach(el=>el.remove());
  game.tiles.forEach((kind,n)=>{
    const item=game.items[kind];
    const [x,y]=point(n);
    const tile=document.createElement('div');
    tile.className='tile '+tone(item);
    tile.id='tile'+n;
    tile.setAttribute('aria-label','第 '+(n+1)+' 格，'+item.title);
    tile.style.left=(x-6.2)+'%';
    tile.style.top=(y-6.2)+'%';
    tile.innerHTML='<small>'+(n+1)+'</small>'+icon(item.icon)+esc(item.label);
    $('board').append(tile);
  });
}

function move(n,hop=false) {
  document.querySelector('.here')?.classList.remove('here');
  $('tile'+n).classList.add('here');
  const [x,y]=point(n);
  const pawn=$('pawn');
  pawn.hidden=false;
  pawn.classList.toggle('stacked',(n>=7&&n<=12)||n>=18);
  pawn.style.left=x+'%';
  pawn.style.top=y+'%';
  $('position').textContent='第 '+(n+1)+' 格 / 24';
  if(hop&&!reduced.matches) pawn.firstElementChild.animate(
    [{transform:'none'},{transform:'translateY(-32%) scale(1.08)'},{transform:'none'}],{duration:255});
}

function render(){
  makeBoard();
  move(game.position);
  const last=game.turns[0];
  dice(last?.dice||5);
  $('stars').textContent=game.stars;
  $('money').textContent=game.money+' 元';
  $('distance').textContent='已飞 '+game.distance+' 格';
  const remaining=Math.max(0,game.daily-game.used);
  $('remaining').textContent=remaining;
  $('roll').disabled=!active()&&!remaining;
  $('roll').textContent=active()?'继续挑战':remaining?'掷骰子':'明天再来';
  $('message').textContent=active()?active().item.title:
    last?'上次掷出 '+last.dice+' 点 · '+last.item.title:'掷出骰子，开启第一次飞行！';
  tick();
}

function tick(){
  if(!game||busy) return;
  const task=active();
  const turn=shown?.status==='active'?shown:task;
  if(!turn?.duration) return;
  const left=Math.min(turn.duration,Math.max(0,Math.ceil(turn.deadline-(Date.now()+offset)/1000)));
  const time=[Math.floor(left/60),left%60].map(n=>String(n).padStart(2,'0')).join(':');
  if(turn.id===task?.id) $('roll').textContent='继续挑战 '+time;
  if(!$('clock')) return;
  $('clock').textContent=time;
  $('clock').classList.toggle('warn',left<=60);
  $('meter').value=left;
  if(!left) $('tip').textContent='时间到啦！慢慢来，完成后再提交。';
}

function openPanel(name,html){
  modal.classList.toggle('management',name==='parent');
  screen=name;
  shown=null;
  $('content').innerHTML=html;
  if(!modal.open) modal.showModal();
  modal.scrollTop=0;
}

function result(turn,arrived=false){
  const {title,tip,mode,stars,amount}=turn.item;
  const activeTask=turn.status==='active';
  const timed=turn.duration&&activeTask;
  const detail=mode==='cash'?amount+' 元 · 线下兑现':mode==='back'?'已后退 '+turn.item.steps+' 步':
    mode==='star'?'已获得 '+stars+' 星':mode==='item'?'已记入奖励，等待家长兑现':'';
  openPanel('result','<div class="hero">'+icon(turn.item.icon)+'</div>'+
    '<div class="eyebrow">掷出 '+turn.dice+' 点 · 第 '+(turn.tile+1)+' 格</div>'+
    '<h2 id="heading">'+esc(title)+'</h2>'+
    (detail?'<strong>'+detail+'</strong>':'')+
    (timed?'<div class="timer" role="timer" id="clock"></div><progress id="meter" max="'+turn.duration+'"></progress>':'')+
    '<p id="tip">'+esc(tip)+'</p>'+
    '<button class="primary" id="continue">'+(activeTask?'我完成了':'知道啦')+'</button>');
  shown=turn;
  $('continue').onclick=()=>activeTask?update('submit',turn.id):modal.close();
  if(arrived&&(reward(turn)||mode==='star')) celebrate();
  tick();
}

async function roll(){
  const start=game.position;
  play(440,550);
  $('message').textContent='骰子转起来啦！';
  const data=await request({action:'roll',version:game.version});
  const turn=data.turns[0];
  sync(data);
  dice(turn.dice,true);
  if(!reduced.matches) $('pawn').firstElementChild.animate(
    [0,-5,4,-3,2,0].map(angle=>({transform:'rotate('+angle+'deg)'})),{duration:1300,easing:'ease-in-out'});
  await wait(1500);
  $('message').textContent='掷出 '+turn.dice+' 点，出发！';
  for(let i=1;i<=turn.dice;i++){
    move((start+i)%24,true);
    play(440+60*i);
    await wait(260);
  }
  if(turn.item.steps){
    $('message').textContent='遇到逆风，后退 '+turn.item.steps+' 步';
    await wait(450);
    for(let i=1;i<=turn.item.steps;i++){
      move((turn.tile-i+24)%24,true);
      play(330);
      await wait(260);
    }
  }
  result(turn,true);
}

function row(turn,actions=''){
  const extra=turn.amount?' · '+turn.amount+' 元':earned(turn)?' +'+earned(turn)+' 星':'';
  return '<div class="row">'+icon(turn.item.icon)+'<div>'+esc(turn.item.title)+
    '<small>'+turn.day.slice(5)+' · '+statusText[turn.status]+extra+'</small></div>'+actions+'</div>';
}
function actionButton(action,id,text,style=''){
  return '<button class="'+style+'" data-action="'+action+'" data-id="'+id+'">'+text+'</button>';
}
function log(type){
  const list=game.turns.filter(t=>type==='cash'?reward(t):type==='stars'?earned(t)>0:true);
  const name={cash:'我的奖励',stars:'我的星星',all:'飞行记录'}[type];
  openPanel('log','<h2 id="heading">'+name+'</h2><p>最近 50 次飞行及未处理记录</p>'+
    (list.map(t=>row(t,t.status==='active'?actionButton('view',t.id,'继续','ok'):'')).join('')||'<p>还没有记录，去飞一圈吧！</p>'));
}

function login(){
  pin='';
  openPanel('login','<h2 id="heading">家长入口</h2><form id="login"><input type="password" aria-label="家长密码" placeholder="请输入家长密码" autocomplete="off" required><button class="primary">进入管理</button></form>');
  const input=$('login').querySelector('input');
  input.focus();
  $('login').onsubmit=e=>{
    e.preventDefault();
    locked(async()=>{
      const value=input.value;
      input.value='';
      await request({pin:value},'/api/parent/auth');
      sync(await request());
      if(!modal.open||screen!=='login') return;
      pin=value;
      parentPanel();
    });
  };
}

function parentPanel(){
  const tasks=game.turns.filter(t=>['active','submitted'].includes(t.status));
  const owes=game.turns.filter(t=>t.status==='owed');
  const taskRows=tasks.map(t=>row(t,(t.status==='submitted'?
    actionButton('approve',t.id,'确认','ok')+actionButton('reject',t.id,'重做'):'')+actionButton('skip',t.id,'跳过'))).join('');
  parentPage('queue','<h3>挑战任务</h3>'+
    (taskRows||'<p>没有待处理任务</p>')+'<h3>线下兑现</h3>'+
    (owes.map(t=>row(t,actionButton('redeem',t.id,'已兑现','ok'))).join('')||'<p>没有待兑现金额</p>')+
    '<h3>飞行设置</h3><form id="prefs"><label>每日掷骰次数<input type="number" required min="1" max="60" id="daily" value="'+game.daily+'"></label>'+
    '<p>次数立即生效。请在「任务与奖励」中为每项任务设置倒计时。</p><button class="primary">保存设置</button></form>');
  $('prefs').onsubmit=e=>{
    e.preventDefault();
    update('settings',null,{daily:Number($('daily').value)});
  };
}

function update(action,id,extra={}){
  locked(async()=>{
    sync(await request({action,id,version:game.version,pin,...extra}));
    if(action==='submit'){
      modal.close();
      const turn=game.turns.find(t=>t.id===id);
      notify(turn.status==='done'?'挑战完成！'+(earned(turn)?'星星 +'+earned(turn):''):'已提交，等待家长确认。');
      play(659,880);
    }else if(modal.open&&screen==='parent'){
      parentPanel();
      notify({settings:'设置已保存',approve:'已确认完成',reject:'已退回重做',skip:'已跳过',redeem:'已标记兑现'}[action]);
    }
  });
}

$('content').onclick=e=>{
  const button=e.target.closest('[data-action]');
  if(!button||busy) return;
  const {action,id}=button.dataset;
  if(action==='view') result(game.turns.find(t=>t.id===Number(id)));
  else update(action,Number(id));
};
$('close').onclick=()=>modal.close();
modal.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
modal.onclose=()=>{
  pin='';
  shown=null;
  screen='';
  $('content').replaceChildren();
  document.body.append($('toast'));
};
$('sound').onclick=()=>{
  $('sound').ariaPressed=String($('sound').ariaPressed!=='true');
  play(784);
};
$('parent').onclick=login;
$('history').onclick=()=>log('all');
document.querySelectorAll('[data-log]').forEach(b=>b.onclick=()=>log(b.dataset.log));
$('roll').onclick=()=>{
  if(!game) return init();
  if(active()) result(active());
  else locked(roll);
};
function init(){
  locked(async()=>{
    sync(await request());
    if(active()) result(active());
  });
}
window.addEventListener('pageshow',e=>{if(e.persisted){modal.close();init()}});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&screen==='parent') modal.close();
  if(!document.hidden&&!modal.open&&!busy) init();
});
setInterval(tick,250);
setInterval(()=>{
  if(game&&!busy&&!modal.open&&!document.hidden&&Date.now()+offset>=game.resetAt*1000) init();
},5000);
if(window.pilotStart) window.pilotStart(init);
else init();
