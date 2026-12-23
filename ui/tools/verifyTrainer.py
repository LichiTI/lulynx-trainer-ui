"""Offline renderer smoke test. No requests reach the trainer."""
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1] / 'dist'
errors = []

def handle(route):
    url = urlparse(route.request.url)
    if url.hostname != 'localhost':
        return route.abort()
    if url.path == '/health':
        return route.fulfill(json={'ok':True})
    if url.path.startswith('/api/'):
        data = {'/api/training_projects': {'projects': [], 'revision': 1},
                '/api/train_drafts': {'drafts': {}, 'revision': 1},
                '/api/tageditor/dataset': {'items': [{'image_path':'a.png','caption_path':'a.txt','caption':'description','caption_revision':'v1','caption_exists':True}], 'total':1},
                '/api/tageditor/interrogate': {'tags':['flower','sky']},
                '/api/train/config/resolve': {'trainer_config_preview':{'verified':True}}}.get(url.path,{})
        return route.fulfill(json={'status':'success','data':data})
    file = root / (url.path.strip('/') or 'index.html')
    if file.is_file() and root in file.resolve().parents:
        return route.fulfill(path=file)
    return route.abort()

with sync_playwright() as driver:
    browser = driver.chromium.launch(channel='msedge')
    page = browser.new_page(viewport={'width':1280,'height':800})
    page.set_default_timeout(3200)
    page.route('**/*',handle)
    page.on('pageerror',lambda error: (errors.append(str(error)),print(str(error)[:120])))
    page.goto('http://localhost/')
    page.wait_for_timeout(700)
    page.screenshot(path='desktop-check.png')
    page.evaluate("window.switchTrainingType('anima-lora')")
    page.route('**/api/pick_file_async*', lambda r:r.fulfill(json={'status':'success','data':{'session_id':'mock'}}))
    page.route('**/api/pick_file_result*', lambda r:r.fulfill(json={'status':'success','data':{'status':'completed','result':{'path':'D:/Models'}}}))
    paths = ['D:/Models/anima.safetensors','D:/Models/second model.safetensors']
    components = {'dit_model':{'found':True,'auto_selected':paths[0],'candidates':[{'path':paths[0]}]},'vae':{'found':True,'auto_selected':'D:/Models/vae.safetensors','candidates':[{'path':'D:/Models/vae.safetensors'}]}}
    page.route('**/api/scan_anima_folder*',lambda r:r.fulfill(json={'status':'success','data':{'components':components}}))
    for index,expected in enumerate(paths):
        if index:
            components['dit_model'].update(auto_selected=None,candidates=[{'path':v} for v in paths])
        page.evaluate('window.openAnimaFolderScanner()')
        if index:
            page.locator('input[name=dit_model]').last.evaluate('el=>el.click()')
            page.locator('[data-scan-apply]').click()
        draft = page.evaluate("JSON.parse(localStorage.getItem('sd-rescripts:ui:sdxl-draft'))")
        for key,value in [('pretrained_model_name_or_path',expected),('vae','D:/Models/vae.safetensors')]:
            assert draft[key] == value, key
            assert page.locator(f'[data-field-key="{key}"] input[type=text]').first.input_value() == value,key
        print('scan passed',index)
    page.evaluate("window.switchTrainingType('sdxl-lora')")
    for mode in ['preview','projects']:
        page.locator(f'[data-workspace={mode}]').click()
        page.wait_for_timeout(130)
        print(page.locator('dialog').inner_text()[:95])
        page.locator('dialog [data-op=close]').click()
    for model in ['moss-image-lora','minimax-h3-lora','ltx25-finetune','pixel-head','sdxl-lora']:
        page.evaluate('id=>window.switchTrainingType(id)',model)
        print(model,page.locator('.trainer-heading').inner_text()[:25], page.locator('[data-field-key]').count())
    page.set_viewport_size({'width':375,'height':800})
    page.wait_for_timeout(200)
    page.screenshot(path='mobile-check.png')
    page.set_viewport_size({'width':1280,'height':800})
    page.locator('[data-module=dataset]').first.click()
    page.locator('.tagger-modes button').last.click()
    page.fill('#hybrid-tagger-path','demo')
    page.select_option('#hybrid-conflict','copy')
    page.click('#btn-run-hybrid-tagger')
    page.wait_for_timeout(250)
    print(page.inner_text('#hybrid-report'))
    assert 'flower, sky' in page.inner_text('#hybrid-results')
    assert not page.locator('[data-module=wizard]').count()
    def navigate(name):
        page.locator(f'[data-module={name}]').first.click()
        page.wait_for_timeout(650)
    navigate('settings')
    assert page.locator('#settings-optimizers input').count() > 1
    page.select_option('#theme-select','light')
    page.wait_for_timeout(600)
    page.click('#style-toggle')
    page.wait_for_timeout(600)
    assert page.input_value('#ui-theme-select') != 'classic'
    page.select_option('#ui-theme-select','classic')
    page.wait_for_timeout(600)
    page.locator('#config-waterfall-toggle').evaluate('el=>{if(!el.checked)el.click()}')
    navigate('logs')
    assert not page.locator('#tb-iframe').get_attribute('src')
    page.route('http://localhost:6007/**',lambda r:r.fulfill(body='TensorBoard mock',content_type='text/html'))
    page.route('**/api/tensorboard/status*',lambda r:r.fulfill(json={'data':{'running':True,'url':'http://localhost:6007'}}))
    page.evaluate('refreshTensorBoardStatus()')
    assert page.locator('#tb-iframe').get_attribute('src') == 'http://localhost:6007/'
    navigate('config')
    print('button',page.locator('.bottom-bar .btn-execute').first.evaluate('el=>getComputedStyle(el).backgroundImage'))
    for selector in ['.waterfall-mini-nav-head','.floating-advisor-head']:
        head = page.locator(selector)
        box = head.bounding_box()
        assert box,selector
        x,y = box['x']+30,box['y']+20
        page.mouse.move(x,y)
        page.mouse.down()
        page.wait_for_timeout(350)
        page.mouse.move(x-75,y+30,steps=6)
        page.mouse.up()
        page.wait_for_timeout(300)
        after = head.bounding_box()
        print(selector,box,after)
        assert abs(after['x']-box['x']+75)<2 and abs(after['y']-box['y']-30)<2
        head.locator('button').last.click()
        page.wait_for_timeout(300)
        assert not head.is_visible()
        mini = page.locator(selector.replace('-head','-mini'))
        box = mini.bounding_box()
        x,y = box['x']+15,box['y']+15
        page.mouse.move(x,y)
        page.mouse.down()
        page.wait_for_timeout(350)
        page.mouse.move(x-55,y-25,steps=5)
        page.mouse.up()
        page.wait_for_timeout(200)
        after = mini.bounding_box()
        assert after and abs(after['x']-box['x']+55)<2 and abs(after['y']-box['y']+25)<2
        mini.click()
        page.wait_for_timeout(250)
        assert head.is_visible()
    page.evaluate("window.switchTrainingType('anima-lora')")
    page.wait_for_timeout(400)
    for key in ['timestep_sampling','gradient_accumulation_steps','native_training_method','training_intent']:
        assert page.locator(f'.config-panel .config-group[data-field-key="{key}"]').count() == 1, key
    for name in ['caption-extra','edit-source-latents','subset-timestep-offsets','validation-settings']:
        assert page.locator('#'+name).evaluate('el=>!el.open'), name
    assert page.locator('#network-settings').count() == 1
    page.locator('#caption-extra > summary').evaluate('el=>el.click()')
    control = page.locator('[data-field-key="gradient_accumulation_steps"] input[type=number]').first
    control.evaluate('el=>el.scrollIntoView({block:"center",behavior:"instant"})')
    page.wait_for_timeout(350)
    control.focus()
    y = control.bounding_box()['y']
    control.press('Control+a')
    control.press_sequentially('16',delay=100)
    assert control.input_value() == '16' and control.evaluate('el=>el===document.activeElement')
    control.blur()
    page.wait_for_timeout(400)
    print('gradient',control.input_value(),y,control.bounding_box()['y'])
    assert abs(control.bounding_box()['y']-y)<3 and control.input_value()=='16'
    assert page.locator('#caption-extra').evaluate('el=>el.open')
    page.screenshot(path='form-check.png')
    browser.close()
    assert not errors,errors[:2]
