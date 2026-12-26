const modes = {task:'学习与生活任务',challenge:'轻量挑战',cash:'现金奖励',item:'实物或权益',star:'星星奖励',back:'后退'};
const icons = {read:'书本',math:'计算器',english:'英语书',clean:'扫帚',push:'运动',one:'金币',five:'礼物',star:'星星',back:'后退'};
const entries = () => Object.entries(game.items).filter(([id])=>id!=='port');
const uses = id => game.tiles.filter(key=>key===id).length;
const options = (pairs,selected) => pairs.map(([key,text])=>
  '<option value="'+esc(key)+'" '+(key===selected?'selected':'')+'>'+esc(text)+'</option>').join('');
const choices = exclude => entries().filter(([key,item])=>key!==exclude&&item.enabled)
  .map(([key,item])=>[key,item.title+' · '+item.category]);
const isTask = mode => mode==='task'||mode==='challenge';

function parentPage(tab,body){
  const tabs={queue:'待处理',library:'任务与奖励',layout:'棋盘编排'};
  openPanel('parent','<h2 id="heading">家长管理</h2><nav class="tabs">'+
    Object.entries(tabs).map(([id,name])=>'<button data-tab="'+id+'" aria-pressed="'+(id===tab)+'">'+name+'</button>').join('')+
    '</nav>'+body);
  $('content').querySelectorAll('[data-tab]').forEach(button=>button.onclick=()=>{
    ({queue:parentPanel,library,layout})[button.dataset.tab]();
  });
}

function saveConfig(items,tiles,after,restore=false){
  locked(async()=>{
    sync(await request({action:restore?'restore':'configure',version:game.version,pin,
      config:restore?undefined:{items,tiles}}));
    if(screen==='parent'&&modal.open){
      after();
      notify(restore?'默认棋盘已恢复':'已保存，下次掷骰生效');
    }
  });
}

function summary(item){
  if(isTask(item.mode)){
    return [item.timer?item.timer+' 分钟':'不计时',item.review?'家长确认':'自主完成',item.stars+' 星'].join(' · ');
  }
  return {cash:item.amount+' 元',item:'线下兑现',back:'后退 '+item.steps+' 步',star:item.stars+' 星'}[item.mode];
}

function library(){
  parentPage('library','<div class="bar"><h3>内容库</h3><button class="blue" id="addItem">＋ 新增内容</button></div>'+
    '<p class="note">编辑后，使用该内容的格子会一起更新。要单独修改某一格，请到「棋盘编排」。</p>'+
    entries().map(([key,item])=>'<div class="row">'+icon(item.icon)+'<div>'+esc(item.title)+
      '<small>'+esc(item.category)+' · '+summary(item)+'</small></div>'+
      '<span class="usage">'+(item.enabled?uses(key)+' 格':'已停用')+'</span>'+
      '<button data-edit="'+key+'">编辑</button></div>').join(''));
  $('addItem').onclick=()=>editor();
  $('content').querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>editor(b.dataset.edit));
}

function layout(selected=1){
  const current=game.tiles[selected];
  const item=game.items[current];
  parentPage('layout','<p class="note">选择格子，再指定内容。第 1 格固定为起点。</p>'+
    '<div class="grid24">'+game.tiles.map((key,index)=>{
      const entry=game.items[key];
      return '<button type="button" data-cell="'+index+'" class="'+tone(entry)+'" aria-pressed="'+(index===selected)+'" '+
        (index===0?'disabled':'')+'><small>'+(index+1)+'</small>'+icon(entry.icon)+esc(entry.label)+'</button>';
    }).join('')+'</div>'+
    '<h3>第 '+(selected+1)+' 格 · '+esc(item.title)+'</h3>'+
    '<select id="assign" aria-label="选择格子内容">'+options(choices(),current)+'</select>'+
    '<p class="note" id="preview"></p>'+
    '<div class="buttons"><button class="blue" id="applyCell">保存此格</button>'+
    '<button id="copyCell">仅改这一格</button><button id="newCell">新增并放入</button></div>'+
    '<button class="danger" id="restore">恢复默认棋盘与内容库</button>');
  $('content').querySelectorAll('[data-cell]').forEach(b=>b.onclick=()=>{
    if(Number(b.dataset.cell)>0) layout(Number(b.dataset.cell));
  });
  $('assign').onchange=()=>$('preview').textContent=summary(game.items[$('assign').value]);
  $('assign').onchange();
  $('applyCell').onclick=()=>{
    const tiles=game.tiles.slice();
    tiles[selected]=$('assign').value;
    saveConfig(game.items,tiles,()=>layout(selected));
  };
  $('copyCell').onclick=()=>editor(null,selected,item);
  $('newCell').onclick=()=>editor(null,selected);
  $('restore').onclick=()=>confirmChange('恢复默认棋盘？','将恢复原来的 24 格、任务及奖励，删除自定义内容。保留已有进度、每日次数、进行中的任务和历史记录。',
    ()=>saveConfig(null,null,layout,true),()=>layout(selected));
}

function confirmChange(title,description,accept,cancel){
  parentPage('layout','<h3>'+esc(title)+'</h3><p>'+esc(description)+'</p>'+
    '<div class="buttons"><button id="cancelChange">取消</button><button class="blue" id="confirmChange">确认恢复</button></div>');
  $('cancelChange').onclick=cancel;
  $('confirmChange').onclick=accept;
}

function editor(key=null,cell=null,copy=null){
  const item=copy||game.items[key]||{mode:'task',category:'阅读',title:'',label:'',tip:'',icon:'read',
    enabled:true,timer:null,review:true,stars:1,amount:0,steps:0};
  const back=()=>cell?layout(cell):library();
  const count=key?uses(key):0;
  const categories=new Set(['阅读','数学','英语','语文','家务','生活习惯','运动','奖励','移动',...entries().map(([,i])=>i.category)]);
  const check=(name,title,checked)=>'<label class="check">'+title+'<input type="checkbox" id="'+name+'" '+(checked?'checked':'')+'></label>';
  const number=(name,title,value,min,max)=>'<label>'+title+'<input type="number" required id="'+name+'" min="'+min+'" max="'+max+'" value="'+value+'"></label>';
  const name=cell?'第 '+(cell+1)+' 格 · 独立内容':key?'编辑内容 · 使用中 '+count+' 格':'新增内容';
  parentPage(cell?'layout':'library',`
    <div class="bar"><h3>${name}</h3><button id="return">返回</button></div>
    <form id="editForm">
      <div class="fields">
        <label>类型<select id="mode">${options(Object.entries(modes),item.mode)}</select></label>
        <label>分类<input id="category" list="categories" maxlength="12" required value="${esc(item.category)}" placeholder="输入自定义分类"></label>
        <datalist id="categories">${[...categories].map(c=>'<option value="'+esc(c)+'"></option>').join('')}</datalist>
        <label>完整名称<input id="title" maxlength="32" required value="${esc(item.title)}" placeholder="如：背五个单词"></label>
        <label>棋盘简称（最多 4 字）<input id="label" maxlength="4" value="${esc(item.label)}" placeholder="留空取名称前四字"></label>
      </div>
      <label>图标<select id="icon">${options(Object.entries(icons),item.icon)}</select></label>
      <label class="description">给孩子的说明<textarea id="tipText" maxlength="120" rows="2">${esc(item.tip)}</textarea></label>
      <div id="taskRules">
        ${check('timed','开启倒计时',!!item.timer)}
        ${number('duration','倒计时（分钟）',item.timer||10,1,60)}
        ${check('review','需要家长确认',item.review)}
      </div>
      ${number('award','奖励星星',item.stars,0,99)}
      ${number('amount','线下金额（元）',item.amount||1,1,999)}
      ${number('steps','后退步数',item.steps||2,1,6)}
      ${cell?'':check('enabled','启用内容',item.enabled)}
      <p class="note" id="advice"></p>
      <div id="replacement" hidden><label>将原有 ${count} 格替换为<select id="replace"><option value="">请选择替代内容</option>${options(choices(key))}</select></label></div>
      <div class="buttons">
        <button class="blue" type="submit" id="saveItem">保存内容</button>
        ${key?'<button type="button" id="deleteItem" class="danger">删除</button>':''}
      </div>
    </form>`);
  let deleting=false;
  const visible=(field,show)=>{
    field.closest('label').hidden=!show;
    field.disabled=!show;
  };
  function refresh(){
    const mode=$('mode').value;
    $('taskRules').hidden=!isTask(mode);
    visible($('duration'),isTask(mode)&&$('timed').checked);
    visible($('award'),isTask(mode)||mode==='star');
    $('award').min=mode==='star'?1:0;
    visible($('amount'),mode==='cash');
    visible($('steps'),mode==='back');
    const replacing=count>0&&(deleting||!$('enabled').checked);
    $('replacement').hidden=!replacing;
    $('replace').required=replacing;
    $('advice').textContent=deleting?'确认删除这项内容？历史记录不受影响。':
      mode==='challenge'?'请只设置安全、轻量的挑战，由家长陪伴。':
      cell?'保存后只替换当前格，其他格保持不变。':
      count?'保存后同步更新 '+count+' 格，不改变已抽中的任务。':'保存后可在「棋盘编排」中放入格子。';
    $('saveItem').textContent=deleting?'确认删除':'保存内容';
    if(key) $('deleteItem').textContent=deleting?'取消删除':'删除';
    $('saveItem').formNoValidate=deleting;
  }
  $('return').onclick=back;
  let autoTitle=!item.title||/^(奖励|收获|后退)/.test(item.title);
  let autoLabel=!item.label||/^(奖|加|退)\d/.test(item.label);
  $('title').oninput=()=>{
    autoTitle=false;
    if($('label').value===item.label&&$('title').value!==item.title) $('label').value='';
  };
  $('label').oninput=()=>{autoLabel=false};
  const updateAmount=()=>{
    const mode=$('mode').value;
    const names={cash:['amount','奖励','元','奖'],star:['award','奖励','星','加'],back:['steps','后退','步','退']};
    if(!names[mode]) return;
    const [field,prefix,suffix,short]=names[mode];
    const n=$(field).value;
    if(autoTitle) $('title').value=prefix+n+suffix;
    if(autoLabel) $('label').value=n.length>2?n+suffix:short+n+suffix;
    if(!$('tipText').value||$('tipText').value.startsWith('遇到一阵逆风，飞机已经退回')){
      $('tipText').value={cash:'已放入我的奖励，请家长线下兑现。',star:'星星已经加入你的收藏！',back:'遇到一阵逆风，飞机已经后退。'}[mode];
    }
  };
  for(const field of ['amount','steps','award']) $(field).oninput=updateAmount;
  $('mode').onchange=()=>{
    const mode=$('mode').value;
    $('icon').value={task:'read',challenge:'push',cash:'one',item:'five',star:'star',back:'back'}[mode];
    $('category').value={task:'阅读',challenge:'运动',cash:'奖励',item:'奖励',star:'奖励',back:'移动'}[mode];
    $('timed').checked=false;
    $('award').value=mode==='challenge'?0:1;
    $('review').checked=mode==='task';
    $('title').value=$('label').value=$('tipText').value='';
    autoTitle=autoLabel=true;
    updateAmount();
    refresh();
  };
  $('timed').onchange=refresh;
  if(!cell) $('enabled').onchange=refresh;
  if(key) $('deleteItem').onclick=()=>{deleting=!deleting;refresh()};
  refresh();
  $('editForm').onsubmit=e=>{
    e.preventDefault();
    const items={...game.items};
    const tiles=game.tiles.slice();
    const id=key||'custom_'+Array.from(crypto.getRandomValues(new Uint32Array(3)),v=>v.toString(16)).join('');
    const mode=$('mode').value;
    const title=$('title').value.trim();
    const task=isTask(mode);
    if(!$('replacement').hidden){
      if(!$('replace').value) return notify('请先选择替代内容。');
      tiles.forEach((k,i)=>{if(k===key) tiles[i]=$('replace').value});
    }
    if(deleting) delete items[id];
    else {
      if(!title||!$('category').value.trim()) return notify('请填写名称和分类。');
      items[id]={
        mode,title,category:$('category').value.trim(),label:$('label').value.trim()||Array.from(title).slice(0,4).join(''),
        tip:$('tipText').value.trim(),icon:$('icon').value,enabled:cell?true:$('enabled').checked,
        timer:task&&$('timed').checked?Number($('duration').value):null,
        stars:task||mode==='star'?Number($('award').value):0,review:task&&$('review').checked,
        amount:mode==='cash'?Number($('amount').value):0,steps:mode==='back'?Number($('steps').value):0
      };
      if(cell) tiles[cell]=id;
    }
    saveConfig(items,tiles,back);
  };
}
