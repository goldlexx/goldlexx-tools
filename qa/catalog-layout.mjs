import assert from 'node:assert/strict';

async function catalogLayout(page, url, direction, theme) {
  await page.goto(url);
  await page.locator('.cat-tab').first().waitFor();
  await page.waitForFunction(mode => document.documentElement.dataset.theme === mode, theme);
  await page.evaluate(() => document.fonts.ready);
  const layout = await page.evaluate(() => {
    const box = element => {
      const { x, y, width, height, bottom } = element.getBoundingClientRect();
      return { x, y, width, height, bottom };
    };
    const parts = ['.site-header__inner', '.action-ribbon', '.directory-toolbar', '.catalog-directory',
      '.privacy-bar', '.home-faq', '.site-footer'].map(selector => box(document.querySelector(selector)));
    const cards = [...document.querySelectorAll('.tool-card-grid .tool-card')].map(box);
    const buttonElements = [...document.querySelectorAll('.cat-tabs .cat-tab')];
    const buttons = buttonElements.map(box);
    const clipped = [document.querySelector('.utility-h1'), document.querySelector('.utility-sub'),
      ...buttonElements, ...document.querySelectorAll('.tool-card__body > *, .privacy-bar p, .home-faq summary, .site-footer a, .site-footer button')]
      .filter(el => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
      .map(el => el.textContent.trim());
    const support = box(document.querySelector('.support-btn'));
    const firstCard = document.querySelector('.tool-card');
    const body = box(firstCard.querySelector('.tool-card__body'));
    const heading = box(document.querySelector('.catalog-directory h2'));
    const style = getComputedStyle(firstCard);
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent');
    const ribbon = document.querySelector('.action-ribbon');
    const title = ribbon.querySelector('.utility-h1');
    const description = ribbon.querySelector('.utility-sub');
    const picker = document.querySelector('.catalog-picker');
    return {
      parts, cards, buttons, clipped, overflow: document.documentElement.scrollWidth > innerWidth,
      intro: {
        card: box(ribbon), title: box(title), description: box(description),
        padding: getComputedStyle(ribbon).padding,
        structure: [...ribbon.querySelectorAll('*')].map(element => [element.tagName, element.className]),
      },
      picker: picker?.getClientRects().length ? box(picker) : null,
      headingGap: cards[0].y - heading.bottom,
      cardStyle: [style.padding, style.borderRadius, body.x - cards[0].x, body.y - cards[0].y],
      supportOffset: [support.x - parts[6].x, support.y - parts[6].y, support.width, support.height],
      accent,
    };
  });
  assert.equal(layout.overflow, false, url);
  assert.deepEqual(layout.clipped, [], url);
  assert.equal(layout.cards.length, direction === 'photo' ? 12 : 14);
  assert.equal(layout.buttons.length, 6);
  assert.deepEqual(layout.intro.structure, [['DIV', 'action-ribbon__intro'], ['H1', 'utility-h1'], ['P', 'utility-sub']]);
  const { width } = page.viewportSize();
  const columns = width < 768 ? 3 : 6;
  for (const [index, cell] of layout.buttons.entries()) {
    assert.equal(cell.x, layout.buttons[index % columns].x);
    assert.equal(cell.width, layout.buttons[index % columns].width);
    assert.equal(cell.y, layout.buttons[Math.floor(index / columns) * columns].y);
    assert.ok(cell.height >= 44, `${url} at ${width}px, category ${index + 1}: ${cell.height}px`);
    if (index % columns) assert.ok(cell.x > layout.buttons[index - 1].x + layout.buttons[index - 1].width);
  }
  if (columns === 3) assert.ok(layout.buttons[3].y >= layout.buttons[0].bottom);
  if (width <= 560) {
    for (const [index, card] of layout.cards.entries()) {
      assert.equal(card.x, layout.cards[0].x);
      if (index) assert.equal(card.y - layout.cards[index - 1].bottom, 12);
    }
  }
  if (direction === 'photo' && width >= 768) {
    const picker = layout.picker;
    assert.ok(picker, url);
    assert.ok(picker.y >= layout.intro.card.bottom && picker.bottom <= layout.parts[2].bottom, url);
    assert.ok(picker.x > layout.buttons.at(-1).x + layout.buttons.at(-1).width, url);
  } else {
    assert.equal(layout.picker, null, url);
  }
  return layout;
}

export async function verifyCatalogLayout(browser, url, png) {
  for (const theme of ['light', 'dark']) {
    const page = await browser.newPage({ colorScheme: theme, serviceWorkers: 'block' });
    try {
      for (const prefix of ['', '/en']) {
        for (const width of [320, 360, 375, 390, 430, 768, 1024, 1280, 1440, 1920]) {
          await page.setViewportSize({ width, height: 900 });
          const photo = await catalogLayout(page, url + prefix + '/photo/', 'photo', theme);
          const docs = await catalogLayout(page, url + prefix + '/documents/', 'documents', theme);
          const scenario = `${prefix || '/ru'} ${theme} ${width}px`;
          const signature = ({ parts, buttons, intro, cards, headingGap, cardStyle, supportOffset }) => ({
            widths: parts.map(part => [part.x, part.width]),
            gaps: parts.slice(1).map((part, i) => part.y - parts[i].bottom),
            headerHeight: parts[0].height,
            filters: buttons.map(button => [button.x, button.y - buttons[0].y, button.width, button.height]),
            intro, headingGap, cardStyle, supportOffset,
            firstRow: cards.filter(card => card.y === cards[0].y).map(({x,y,width}) => [x,y,width]),
          });
          assert.deepEqual(signature(photo), signature(docs), scenario);
          assert.notEqual(photo.accent, docs.accent, scenario);
        }
      }

      const image = { name: 'catalog.png', mimeType: 'image/png', buffer: png };
      for (const [width, prefix, label] of [[390, '/en', 'Choose photo'], [1440, '', 'Выбрать фото']]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(url + prefix + '/photo/');
        if (width < 768) await page.locator('#mobile-menu-toggle').click();
        const chooser = page.waitForEvent('filechooser');
        await page.getByRole('button', { name: label, exact: true }).click();
        await (await chooser).setFiles(image);
        await page.waitForURL(url + prefix + '/compress/');
        await page.waitForFunction(name => document.querySelector('#photo-name')?.textContent === name, image.name);
        if (width < 768) await page.locator('#mobile-menu-toggle').click();
        assert.ok(await page.locator('#mobile-choose-photo').isHidden());
        assert.ok(await page.locator('#home-drop-btn').isHidden());
      }

      await page.goto(url + '/photo/');
      const dataTransfer = await page.evaluateHandle(bytes => {
        const transfer = new DataTransfer();
        transfer.items.add(new File([new Uint8Array(bytes)], 'drop.png', { type: 'image/png' }));
        return transfer;
      }, [...png]);
      await page.locator('.action-ribbon').dispatchEvent('drop', { dataTransfer });
      await dataTransfer.dispose();
      await page.waitForURL(url + '/compress/');
      await page.waitForFunction(() => document.querySelector('#photo-name')?.textContent === 'drop.png');
    } finally {
      await page.close();
    }
  }
}
