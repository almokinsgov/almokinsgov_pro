"""Optional integration smoke test: python -m playwright install chromium, then python browser-smoke.py"""
from playwright.sync_api import sync_playwright
from pathlib import Path
import os
BASE=f"http://127.0.0.1:{os.environ.get('ROADTRACE_TEST_PORT', '8787')}"
out=Path(__file__).resolve().parent
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    context=browser.new_context(viewport={'width':1440,'height':900},permissions=['geolocation'],geolocation={'latitude':-35.115,'longitude':173.263,'accuracy':9},accept_downloads=True)
    page=context.new_page()
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.goto(BASE,wait_until='domcontentloaded',timeout=15000)
    page.wait_for_timeout(1200)
    assert page.locator('h1').first.inner_text().startswith('Live Recorder')
    page.screenshot(path=str(out/'preview-desktop.png'),full_page=True)
    page.locator('#demo-load').evaluate('(el) => el.click()')
    page.wait_for_timeout(700)
    page.locator('[data-tab="library"]').first.click()
    page.wait_for_timeout(500)
    assert page.locator('#library-list .track-row').count()==2
    assert 'DEMO' in page.locator('#selected-title').inner_text()
    assert page.locator('#library-speed-chart').is_visible()
    assert 'Max' in page.locator('#library-analytics-stats').inner_text() or 'MAX' in page.locator('#library-analytics-stats').inner_text()
    page.locator('[data-tab="compare"]').first.click()
    page.wait_for_timeout(400)
    assert page.locator('#compare-content').is_visible()
    assert '%' in page.locator('#compare-similarity').inner_text()
    assert page.locator('#compare-accel-chart').is_visible()
    print('COMPARE:',page.locator('#compare-difference').inner_text(),page.locator('#compare-similarity').inner_text())
    page.locator('[data-tab="builder"]').first.click()
    page.locator('#map-builder').click(position={'x':210,'y':140})
    page.locator('#map-builder').click(position={'x':310,'y':200})
    assert page.locator('#builder-points').inner_text()=='2'
    page.locator('#builder-name').fill('Automation manual route')
    page.locator('#builder-save').click()
    page.wait_for_timeout(350)
    assert page.locator('#library-list .track-row').count()==3
    page.locator('[data-tab="live"]').first.click()
    page.locator('#start-btn').click()
    page.wait_for_timeout(1800)
    assert 'RECORDING' in page.locator('#record-state').inner_text()
    context.set_geolocation({'latitude':-35.1154,'longitude':173.2634,'accuracy':7})
    page.wait_for_timeout(1600)
    page.locator('#pause-btn').click()
    assert 'PAUSED' in page.locator('#record-state').inner_text()
    page.locator('#pause-btn').click()
    context.set_geolocation({'latitude':-35.1158,'longitude':173.264,'accuracy':7})
    page.wait_for_timeout(1500)
    page.locator('#stop-btn').click()
    page.wait_for_timeout(800)
    print('POINTS IN LIBRARY:',page.locator('#library-list .track-row').count())
    print('BROWSER ERRORS:',errors)
    assert not errors,errors
    # On mobile, verify a phone-sized navigation and no JS crashes.
    mobile=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,device_scale_factor=2)
    pm=mobile.new_page()
    mobile_errors=[]
    pm.on('pageerror',lambda e:mobile_errors.append(str(e)))
    pm.goto(BASE,wait_until='domcontentloaded')
    pm.wait_for_timeout(400)
    assert pm.locator('.mobile-nav').is_visible()
    pm.screenshot(path=str(out/'preview-mobile.png'),full_page=True)
    print('MOBILE ERRORS:',mobile_errors)
    assert not mobile_errors
    mobile.close()
    context.close()
    browser.close()
