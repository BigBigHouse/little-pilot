window.pilotStart = async start => {
  window.addEventListener("blur", () => {
    if (screen === "parent" || screen === "login") modal.close();
  });
  const setup = document.createElement("dialog");
  setup.setAttribute("aria-label", "家长初始设置");
  setup.innerHTML = `
    <h2>请家长设置管理密码</h2>
    <p>输入 4 至 12 位数字。以后进入家长管理时需要这个密码。</p>
    <form>
      <input type="password" inputmode="numeric" autocomplete="new-password" required
        maxlength="12" placeholder="家长密码" aria-label="家长密码">
      <input type="password" inputmode="numeric" autocomplete="new-password" required
        maxlength="12" placeholder="再次输入密码" aria-label="再次输入密码">
      <div role="alert" style="color:#b33e14"></div>
      <button class="primary">开始游戏</button>
    </form>`;
  const warning = setup.querySelector('[role="alert"]');
  const [first, repeat] = setup.querySelectorAll("input");
  const submit = setup.querySelector("button");
  setup.oncancel = e => e.preventDefault();
  setup.querySelector("form").onsubmit = async e => {
    e.preventDefault();
    if (!/^[0-9]{4,12}$/.test(first.value)) {
      warning.textContent = "请使用 4 至 12 位数字。";
      return;
    }
    if (first.value !== repeat.value) {
      warning.textContent = "两次密码不一致，请重新输入。";
      return;
    }
    submit.disabled = true;
    try {
      const result = await window.pilotRequest({url:"/setup",pin:first.value});
      if (!result.ok) throw Error(result.error);
      setup.remove();
      start();
    } catch {
      warning.textContent = "保存失败，请重新打开游戏。";
      submit.disabled = false;
    }
  };
  try {
    if (!await window.pilotNeedsSetup()) return start();
    document.body.append(setup);
    setup.showModal();
  } catch {
    $("message").textContent = "启动失败，请关闭窗口后重新打开。";
  }
};
