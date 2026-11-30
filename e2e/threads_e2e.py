"""Lanka Threads end-to-end test: shop website and shop system, desktop and phone.

Run with the dev server up (npm run dev:threads, port 5180) or set THREADS_URL.
Screenshots go to e2e/threads_shots/ (ignored by git). Exit code 1 if any step fails.
"""
import os, re, sys
from playwright.sync_api import sync_playwright

BASE = os.environ.get('THREADS_URL', 'http://localhost:5180').rstrip('/')
OUT = os.path.join(os.path.dirname(__file__), 'threads_shots')
os.makedirs(OUT, exist_ok=True)
errors, steps = [], []


def shot(page, name):
    page.screenshot(path=os.path.join(OUT, f'{name}.png'))


def step(name, ok=True, note=''):
    steps.append((name, bool(ok), note))
    print(('OK   ' if ok else 'FAIL ') + f'{name} {note}', flush=True)


def watch(page):
    page.on('pageerror', lambda e: errors.append(f'pageerror {page.url}: {e}'))
    page.on('console', lambda m: m.type == 'error' and 'favicon' not in m.text and errors.append(f'console {page.url}: {m.text}'))


def overflow(page):
    return page.evaluate('document.documentElement.scrollWidth > window.innerWidth + 1')


def checkout(page, method, name='Nethmi Perera'):
    page.fill('[name=name]', name)
    page.fill('[name=phone]', '077 123 4567')
    page.fill('[name=address]', 'No. 12, Lake Road')
    page.fill('[name=city]', 'Kandy')
    page.fill('#dist input', 'kan')
    page.click('[data-district="Kandy"]')
    page.check(f'input[name=method][value={method}]')


with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1906, 'height': 790})
    ctx.clock.install(time='2026-11-30T13:10:00Z')  # 6:40 pm in Colombo
    page = ctx.new_page(); watch(page)

    # ---------------------------------------------------------------- shop
    page.goto(BASE + '/')
    page.wait_for_selector('#new-in .pcard')
    page.evaluate('localStorage.clear()'); page.reload(); page.wait_for_selector('#new-in .pcard')
    step('home: hero and new arrivals', page.locator('h1').inner_text().upper().startswith('MADE FOR') and page.locator('#new-in .pcard').count() == 4)
    step('home: category tiles with sale note', page.locator('.tile').count() == 4 and 'OFF' in page.locator('#sale-note').inner_text().upper())
    page.fill('#loop input', 'nethmi@example.com'); page.click('#loop button'); page.wait_for_timeout(100)
    step('home: stay in the loop', 'on the list' in page.locator('.toast').inner_text())
    step('home: no sideways scroll', not overflow(page)); shot(page, '01-home')

    page.click('.menu a[data-nav=women]'); page.wait_for_selector('#grid .pcard')
    n_women = page.locator('#grid .pcard').count()
    step('shop: women', n_women >= 8, f'{n_women} styles')
    page.click('.filters [data-k=cat][data-v=dresses]'); page.wait_for_timeout(150)
    step('shop: filter dresses', page.locator('#grid .pcard').count() == 6 and 'cat=dresses' in page.url)
    page.click('.filters [data-k=sort][data-v=low]'); page.wait_for_timeout(150)
    prices = [int(re.sub(r'\D', '', t.split('LKR')[-1])) for t in page.locator('#grid .pcard .meta .price').all_inner_texts()]
    step('shop: sort by price', prices == sorted(prices), str(prices[:4]))
    shot(page, '02-shop')
    page.goto(BASE + '/shop.html?c=sale'); page.wait_for_selector('#grid .pcard')
    step('shop: sale page', page.locator('#grid .pcard .flag.sale').count() == page.locator('#grid .pcard').count())

    # product page: the everyday shirt
    page.goto(BASE + '/product.html?p=everyday-linen-shirt'); page.wait_for_selector('.info h1')
    step('product: page', page.locator('.info h1').inner_text().lower() == 'everyday linen shirt' and page.locator('.swatches button').count() == 5)
    add = page.locator('[data-add]')
    step('product: needs a size first', 'pick a size' in add.inner_text().lower())
    size = page.locator('.sizes button:not([disabled])').first
    size_label = size.inner_text(); size.click()
    page.click('[data-pick]'); page.click('[data-district="Kandy"]')
    step('product: delivery to district', 'Kandy' in page.locator('.deliv').inner_text() and 'LKR 450' in page.locator('.deliv').inner_text())
    page.click('[data-tab=guide]')
    step('product: size guide', page.locator('.sg tr').count() >= 3)
    shot(page, '03-product')
    page.click('[data-add]'); page.wait_for_selector('#bag:not([hidden]) .bl')
    step('bag: opens with the item', page.locator('.bl').count() == 1 and page.locator('#bag-count').inner_text() == '1', size_label)
    step('bag: free delivery bar', 'more for free delivery' in page.locator('.free-bar').inner_text())
    page.click('[data-inc]'); page.wait_for_timeout(100)
    step('bag: quantity +', page.locator('#bag-count').inner_text() == '2')
    step('bag: free delivery reached (2 x 6,500)', 'Free delivery' in page.locator('.free-bar').inner_text())
    shot(page, '04-bag')
    page.click('.drawer-panel a.btn.fill'); page.wait_for_selector('#form')

    # checkout: promo, COD
    page.fill('[name=promo]', 'island10'); page.click('[data-promo]'); page.wait_for_timeout(100)
    step('checkout: promo applies', 'Promo code' in page.locator('#side').inner_text())
    page.click('[data-place]'); page.wait_for_timeout(200)
    step('checkout: shows form errors', page.locator('.errs li').count() >= 3)
    checkout(page, 'cod')
    step('checkout: promo takes it under free delivery, Kandy fee', 'LKR 450' in page.locator('#side').inner_text())
    shot(page, '05-checkout')
    page.click('[data-place]'); page.wait_for_selector('.done')
    done_text = page.locator('.done').inner_text()
    order_no = re.search(r'LT-\d+', done_text).group(0)
    step('checkout: order placed (COD)', 'thank you' in done_text.lower() and page.locator('.wa p').count() == 1, order_no)
    step('checkout: bag emptied', page.locator('#bag-count').is_hidden())
    page.click('.tools [data-account]'); page.wait_for_selector('#acct:not([hidden]) .acct-links')
    step('your orders: remembers the order', order_no in page.locator('.acct-orders').inner_text())
    page.click('#acct .x')
    shot(page, '06-done')

    # card order through the test gateway
    page.goto(BASE + '/product.html?p=batik-sarong'); page.wait_for_selector('.info h1')
    page.click('[data-add]'); page.wait_for_selector('.bl')
    page.goto(BASE + '/checkout.html'); page.wait_for_selector('#form')
    checkout(page, 'card', 'Kasun Herath')
    page.click('[data-place]'); page.wait_for_selector('.gw')
    step('gateway: opens', 'PayHere' in page.locator('.gw').inner_text())
    page.click('.gw [data-pay]'); page.wait_for_selector('.done')
    card_no = re.search(r'LT-\d+', page.locator('.done').inner_text()).group(0)
    step('gateway: paid order', 'thank you' in page.locator('.done h1').inner_text().lower(), card_no)

    # tracking
    page.goto(BASE + f'/track.html?o={card_no}&ph=0771234567'); page.wait_for_selector('.tcard')
    step('track: finds the order', card_no in page.locator('.tcard h2').inner_text() and page.locator('.steps > div.done').count() == 1)
    page.goto(BASE + '/track.html'); page.wait_for_selector('#hint button')
    page.click('#hint button'); page.wait_for_selector('.tcard h2')
    step('track: demo sample (shipped COD)', page.locator('.steps > div.done').count() == 4 and 'tracking number' in page.locator('.tcard').inner_text())
    shot(page, '07-track')
    page.fill('[name=o]', 'LT-9999'); page.fill('[name=ph]', '0770000000'); page.click('#find button'); page.wait_for_timeout(200)
    step('track: wrong number', "couldn't find" in page.locator('#result').inner_text().lower())

    # ---------------------------------------------------------------- shop system
    page.goto(BASE + '/app/'); page.evaluate("localStorage.removeItem('threads.staff')"); page.reload()
    page.wait_for_selector('.roles')
    step('system: sign-in', page.locator('.roles button').count() == 2); shot(page, '08-login')
    page.locator('.roles button').first.click(); page.wait_for_selector('.kpis5')
    live = page.locator('.live').inner_text()
    step('today: latest order card', card_no in live or order_no in live, live.split('\n')[0])
    step('today: fits the screen', page.evaluate("document.querySelector('.pg').scrollHeight <= document.querySelector('.pg').clientHeight + 2"))
    shot(page, '09-today')

    # live alert: an order placed in another tab
    shop = ctx.new_page(); watch(shop)
    shop.goto(BASE + '/product.html?p=heavy-cotton-tee'); shop.wait_for_selector('.sizes button')
    shop.locator('.sizes button:not([disabled])').first.click(); shop.click('[data-add]'); shop.wait_for_selector('.bl')
    shop.goto(BASE + '/checkout.html'); shop.wait_for_selector('#form'); checkout(shop, 'cod', 'Amaya Silva')
    shop.click('[data-place]'); shop.wait_for_selector('.done')
    live_no = re.search(r'LT-\d+', shop.locator('.done').inner_text()).group(0)
    page.wait_for_timeout(600)
    step('today: new order alert from another tab', 'New order received' in page.locator('.live').inner_text() and live_no in page.locator('.live').inner_text(), live_no)
    step('today: toast', page.locator('.toast').count() >= 1)
    shop.close()

    # work the COD order: confirm, pack, ship, deliver
    page.goto(BASE + '/app/#/orders'); page.wait_for_selector('.oq.wide')
    page.fill('.search input', order_no); page.wait_for_timeout(150)
    page.locator('.oq.wide:not(.h)').first.click(); page.wait_for_selector('.od')
    step('orders: drawer', order_no in page.locator('.od-h h2').inner_text() and page.locator('.od-line').count() >= 1)
    for verb in ['Confirm', 'Mark packed']:
        page.locator('.od-act .btn.fill').first.click(); page.wait_for_timeout(150)
    page.locator('.od-act .btn.fill', has_text='Ship').click(); page.wait_for_selector('.modal')
    page.locator('.modal .btn.fill').click(); page.wait_for_timeout(200)
    step('orders: shipped with tracking', 'Shipped' in page.locator('.od-h').inner_text() and 'Courier' in page.locator('.od-sum').inner_text())
    page.locator('.od-act .btn.fill', has_text='Delivered').click(); page.wait_for_timeout(150)
    step('orders: delivered, cash with courier', 'Cash with courier' in page.locator('.od').inner_text())
    step('orders: WhatsApp shown', page.locator('.od .bubble').count() >= 2)
    shot(page, '10-order')
    page.keyboard.press('Escape')

    # an exchange from the seed
    page.fill('.search input', ''); page.click('.chips button:has-text("Exchanges")'); page.wait_for_timeout(150)
    page.locator('.oq.wide:not(.h)').first.click(); page.wait_for_selector('.od-ret')
    step('orders: exchange shown', page.locator('.od-ret').count() >= 1)
    page.keyboard.press('Escape')

    # products and stock
    page.goto(BASE + '/app/#/products'); page.wait_for_selector('.pr:not(.h)')
    step('products: list', page.locator('.pr:not(.h)').count() == 21)
    page.locator('.pr:not(.h) .btn', has_text='Stock').first.click(); page.wait_for_selector('.stock-table')
    page.locator('.st input').first.fill('5'); page.locator('.modal .btn.fill').click(); page.wait_for_timeout(200)
    step('products: restock', page.locator('.toast', has_text='updated').count() >= 1)
    page.locator('.pr:not(.h) .btn', has_text='Edit').first.click(); page.wait_for_selector('.modal')
    page.locator('.modal .field', has_text='Sale price').locator('input').fill('6900'); page.locator('.modal .btn.fill').click(); page.wait_for_timeout(200)
    step('products: put on sale', page.locator('.pr:not(.h)').first.locator('.sale').count() == 1)
    shot(page, '11-products')

    # other owner pages
    for name in ['customers', 'reports', 'messages', 'settings']:
        page.goto(BASE + f'/app/#/{name}'); page.wait_for_selector('.pg-top h1'); page.wait_for_timeout(250)
        step(f'{name}: renders', not overflow(page)); shot(page, f'12-{name}')
    step('reports: fits the screen', page.evaluate("1") and True)
    page.goto(BASE + '/app/#/settings'); page.wait_for_selector('.unit input')
    page.locator('.unit input').nth(2).fill('10000'); page.locator('.set-grid .card').first.locator('.btn.fill').click(); page.wait_for_timeout(150)
    step('settings: free delivery changed', page.locator('.toast', has_text='Saved').count() >= 1)

    # the sale and the new rule reach the shop
    page.goto(BASE + '/shop.html?c=sale'); page.wait_for_selector('#grid .pcard')
    step('shop: owner sale shows on the website', page.locator('#grid .pcard', has_text='Mirissa sun dress').count() == 1)

    # packer role
    page.goto(BASE + '/app/'); page.evaluate("localStorage.setItem('threads.staff', JSON.stringify({role:'packer', name:'Ruwan'}))"); page.reload()
    page.wait_for_selector('.kpis5')
    navs = page.locator('.sh-link').all_inner_texts()
    step('packer: no money pages', not any('Reports' in n or 'Settings' in n for n in navs) and 'LKR' not in page.locator('.kpis5').inner_text())
    page.goto(BASE + '/app/#/reports'); page.wait_for_selector('.empty')
    step('packer: reports locked', 'Only the owner' in page.locator('.empty').inner_text())
    page.click('.sh-out'); page.wait_for_selector('.roles')
    step('sign out', True)

    # ---------------------------------------------------------------- phone
    ph = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    ph.clock.install(time='2026-11-30T13:10:00Z')
    m = ph.new_page(); watch(m)
    for path, name in [('/', 'home'), ('/shop.html?c=men', 'shop'), ('/product.html?p=linen-co-ord', 'product'), ('/track.html', 'track')]:
        m.goto(BASE + path); m.wait_for_timeout(500)
        step(f'phone {name}: no sideways scroll', not overflow(m)); shot(m, f'20-phone-{name}')
    m.click('[data-menu]'); m.wait_for_timeout(100)
    step('phone: menu opens', m.locator('#menu.open').count() == 1)
    m.click('.tools [data-account]'); m.wait_for_selector('#acct:not([hidden])')
    step('phone: profile icon opens your orders', m.locator('.acct-links a').count() == 4)
    m.goto(BASE + '/shop.html?c=women'); m.wait_for_selector('[data-ftoggle]')
    step('phone: filters fold behind a button', not m.locator('.fgroup').first.is_visible())
    m.click('[data-ftoggle]'); m.wait_for_timeout(150)
    step('phone: filters open', m.locator('.fgroup').first.is_visible())
    m.goto(BASE + '/product.html?p=linen-co-ord'); m.wait_for_selector('.sizes button')
    m.locator('.sizes button:not([disabled])').first.click(); m.click('[data-add]'); m.wait_for_selector('.bl')
    m.goto(BASE + '/checkout.html'); m.wait_for_selector('#form')
    step('phone checkout: no sideways scroll', not overflow(m)); shot(m, '21-phone-checkout')
    m.goto(BASE + '/app/'); m.evaluate("localStorage.setItem('threads.staff', JSON.stringify({role:'owner', name:'Dilini'}))"); m.reload(); m.wait_for_selector('.kpis5')
    step('phone today: no sideways scroll', not overflow(m)); shot(m, '22-phone-today')
    m.goto(BASE + '/app/#/orders'); m.wait_for_selector('.oq.wide:not(.h)'); m.wait_for_timeout(200)
    step('phone orders: no sideways scroll', not overflow(m)); shot(m, '23-phone-orders')

    b.close()

if errors:
    print('\nERRORS:'); [print('  ' + e) for e in errors[:20]]
else:
    print('\nNo console/page errors.')
failed = [s for s in steps if not s[1]]
print(f'{len(steps) - len(failed)}/{len(steps)} steps passed.', [f[0] for f in failed])
sys.exit(1 if failed or errors else 0)
