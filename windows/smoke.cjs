// Smoke-test the packaged UI and Python bridge on a build host with Chromium.
const {chromium} = require('playwright');
const {spawn} = require('node:child_process');
const {join,resolve} = require('node:path');
const {mkdtempSync,readFileSync} = require('node:fs');
const {tmpdir} = require('node:os');
const assert = require('node:assert/strict');
const {createInterface} = require('node:readline');

(async()=>{
  const app = resolve(process.argv[2]);
  const data = mkdtempSync(join(tmpdir(),'pilot-test-'));
  const browser = await chromium.launch({executablePath:process.env.CHROME,args:['--disable-gpu']});
  const board = readFileSync(join(app,'board.html'),'utf8');
  const errors = [];
  let engine;
  async function load() {
    engine = spawn('python3',['-B','-u','-c',
      'import flight,engine,sys;flight.random.randint=lambda a,b:3;engine.run(engine.Path(sys.argv[1]))',data],
      {cwd:join(app,'runtime'),stdio:['pipe','pipe','inherit']});
    const output = createInterface({input:engine.stdout})[Symbol.asyncIterator]();
    const read = async()=>JSON.parse((await output.next()).value);
    const setup = (await read()).setup;
    const page=await browser.newPage();
    page.setDefaultTimeout(5000);
    page.on('pageerror',error=>errors.push(error));
    await page.exposeFunction('pilotNeedsSetup',()=>setup);
    await page.exposeFunction('pilotRequest',async message=>{
      engine.stdin.write(JSON.stringify(message)+'\n');
      return read();
    });
    await page.setContent(board);
    return page;
  }
  try {
    let p = await load();
    await p.fill('[aria-label="家长密码"]','1234');
    await p.fill('[aria-label="再次输入密码"]','5678');
    await p.click('button:has-text("开始游戏")');
    assert.match(await p.innerText('[role="alert"]'),/不一致/);
    await p.fill('[aria-label="再次输入密码"]','1234');
    await p.click('button:has-text("开始游戏")');
    await p.waitForSelector('#tile23');
    const plane=await p.locator('#pawn svg use').evaluate(n=>n.getBBox().width>0);
    assert(plane,'Offline plane artwork failed to load');
    await p.click('#roll');
    await p.waitForSelector('#clock');
    assert.equal(await p.innerText('#heading'),'写一页数学题');
    const pawnPosition=()=>p.evaluate(()=>document.getElementById('pawn').style.left);
    const landed=await pawnPosition();
    assert.equal(await p.locator('.tile.here').getAttribute('id'),'tile3');
    await p.waitForFunction(()=>document.getElementById('clock').textContent.startsWith('09:'));
    const time=await p.innerText('#clock');
    assert.match(time,/^09:5/);
    await p.close();
    engine.stdin.end();
    p=await load();
    await p.waitForSelector('#clock');
    assert.equal(await pawnPosition(),landed);
    assert((await p.innerText('#clock'))<=time);
    await p.click('#continue');
    await p.click('#parent');
    await p.fill('#login input','1234');
    await p.click('#login button');
    await p.click('[data-action="approve"]');
    await p.click('#close');
    assert.equal(await p.innerText('#stars'),'1');
    assert.equal(await p.innerText('#remaining'),'2');
    async function parent(){
      await p.click('#parent');
      await p.fill('#login input','1234');
      await p.click('#login button');
      await p.waitForSelector('#prefs');
    }
    await parent();
    await p.click('[data-tab=layout]');
    await p.click('[data-cell="6"]');
    await p.click('#newCell');
    assert.equal(await p.isChecked('#timed'),false);
    assert.equal(await p.isVisible('#duration'),false);
    await p.fill('#title','自己叠衣服');
    await p.fill('#label','叠衣服');
    await p.fill('#category','自理');
    await p.selectOption('#icon','clean');
    await p.uncheck('#review');
    await p.fill('#award','3');
    await p.click('#saveItem');
    await p.waitForSelector('[data-cell="6"]:has-text("叠衣服")');
    assert.match(await p.innerText('[data-cell="16"]'),/奖5元/);
    await p.click('#close');
    await p.click('#roll');
    await p.waitForSelector('#continue');
    assert.equal(await p.innerText('#heading'),'自己叠衣服');
    assert.equal(await p.locator('#clock, #meter').count(),0);
    await p.click('#continue');
    await p.waitForSelector('#stars:has-text("4")');
    await parent();
    await p.click('[data-tab=library]');
    await p.click('[data-edit=read]');
    await p.check('#timed');
    await p.fill('#duration','7');
    await p.click('#saveItem');
    await p.waitForSelector('[data-edit=read]');
    await p.click('#close');
    await p.close();
    engine.stdin.end();
    p=await load();
    await p.waitForSelector('#tile23');
    assert.match(await p.innerText('#tile6'),/叠衣服/);
    await p.click('#roll');
    await p.waitForSelector('#clock');
    assert.equal(await p.innerText('#heading'),'读五篇文章');
    assert.match(await p.innerText('#clock'),/^(07:00|06:59)$/);
    await p.click('#close');
    await parent();
    await p.click('[data-tab=layout]');
    await p.click('#restore');
    await p.click('#confirmChange');
    await p.waitForSelector('[data-cell="6"]:has-text("奖5元")');
    await p.click('#close');
    assert.equal(await p.innerText('#stars'),'4');
    await p.click('#roll');
    await p.waitForSelector('#clock');
    assert.equal(await p.innerText('#heading'),'读五篇文章');
    console.log('PASS: per-cell override, untimed self completion, stars, timed reading, reset preserves pending task.');
    assert.deepEqual(errors,[]);
    console.log('PASS: first launch, PIN mismatch, setup, math roll, timer, restart, submit and approve.');
  } finally {
    engine?.stdin.end();
    await browser.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1});
