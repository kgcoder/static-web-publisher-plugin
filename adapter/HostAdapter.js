/*
RW Reader

Copyright (c) 2025 Karen Grigorian
Code licensed under the MIT License.

This software implements document types defined by the Reader's Web project.

Reader's Web document types are licensed under CC BY-ND 4.0 and are maintained externally.

For the official list of document types and specifications, see:
https://github.com/kgcoder/readers-web-specs
*/

import { setFontSet } from '../reader/Fonts.js'
import g from '../reader/Globals.js'
import { getHdocJsonAndContentFromCurrentDocument, parseHtmlPageWithEmbeddedHDoc } from '../reader/parsers/EmbHDOCParser.js'
import { parseStaticContent } from "../reader/parsers/ParsingManager.js"
import { addListenersToContainer, applyAllSavedSettings, dispatchReaderReady, loadUIAndIcons } from "../reader/readerStartUp.js"
import { EXTENSION_URL } from '../includes/extension-url.js'


// Shown when the site owner has disabled the proxy (Settings > "Disable proxy endpoint"):
// explains why a connected document on another site can't be opened, and how the extension
// gets around it. Uses the reader's popup styles (.swp-comment-popup*, reader/reader.css).
// If several documents fail at once (e.g. "Download all connected documents"), they're
// listed in one popup.
function showCrossOriginPopup(url) {
    const existing = document.querySelector('.rw-cross-origin-popup')
    if (existing) {
        const urls = existing.querySelector('.rw-cross-origin-urls')
        const listed = Array.prototype.some.call(urls.children, item => item.textContent === url)
        if (!listed) urls.appendChild(urlItem(url))
        updateCrossOriginMessage(existing)
        return
    }

    const overlay = document.createElement('div')
    overlay.className = 'swp-comment-popup-overlay'

    const popup = document.createElement('div')
    popup.className = 'swp-comment-popup rw-cross-origin-popup'
    popup.setAttribute('role', 'dialog')
    popup.setAttribute('aria-modal', 'true')

    const close = () => {
        overlay.remove()
        document.removeEventListener('keydown', onKeyDown)
    }
    const onKeyDown = e => { if (e.key === 'Escape') close() }

    const closeBtn = document.createElement('button')
    closeBtn.className = 'swp-comment-popup-close'
    closeBtn.textContent = '✕'
    closeBtn.title = 'Close'
    closeBtn.setAttribute('aria-label', 'Close')
    closeBtn.addEventListener('click', close)

    const message = document.createElement('p')
    message.className = 'rw-cross-origin-message'

    const list = document.createElement('ul')
    list.className = 'rw-cross-origin-urls'
    list.appendChild(urlItem(url))

    const workaround = document.createElement('p')
    workaround.textContent = 'You can get around this restriction by installing the RW Reader extension and reloading this page.'

    const link = document.createElement('a')
    link.className = 'rw-cross-origin-extension-link'
    link.href = EXTENSION_URL
    link.target = '_blank'
    link.rel = 'noopener'
    link.textContent = 'Get RW Reader for Chrome'

    popup.append(closeBtn, message, list, workaround, link)
    updateCrossOriginMessage(popup)
    overlay.appendChild(popup)
    overlay.addEventListener('click', e => { if (e.target === overlay) close() })
    document.addEventListener('keydown', onKeyDown)
    document.body.appendChild(overlay)
    closeBtn.focus()
}

// One document, several documents on one other site, or documents on several sites.
function updateCrossOriginMessage(popup) {
    const urls = Array.prototype.map.call(popup.querySelectorAll('.rw-cross-origin-urls li'), item => item.textContent)
    const hosts = new Set(urls.map(url => {
        try {
            return new URL(url).host
        } catch (e) {
            return url
        }
    }))
    let text
    if (urls.length === 1) text = "This document can't be loaded here because it's hosted on another site:"
    else if (hosts.size === 1) text = "These documents can't be loaded here because they're hosted on another site:"
    else text = "These documents can't be loaded here because they're hosted on other sites:"
    popup.querySelector('.rw-cross-origin-message').textContent = text
}

function urlItem(url) {
    const item = document.createElement('li')
    item.textContent = url
    return item
}

export default class HostAdapter {

    
    allowFontResizing = false
    allowDynamicThemeChange = false
    
    mainDocumentTitleSpanId = "CurrentDocumentTitleSpan-rwp"
    mainDocumentInfoButtonId = "CurrentDocumentInfoButton-rwp"
    currentDocumentCloseButtonId = "shouldn't-exist"
    
    shouldBlockCrossOriginCommentsRequests = true
    isPromotionalButtonSupported = true

    // Set when the proxy answers with X-RW-Proxy-Disabled (page rendered or cached
    // before the site owner disabled it), so later documents aren't attempted either.
    proxyFoundDisabled = false

    // Pages on other sites are fetched through the proxy, unless the site owner has
    // disabled it (Settings > "Disable proxy endpoint"). The reader then doesn't try
    // to load them and calls showCrossOriginFetchBlocked() instead.
    get canFetchCrossOriginPages() {
        const disabledInSettings = window.vcReaderData != null && !!window.vcReaderData.proxyDisabled
        return !disabledInSettings && !this.proxyFoundDisabled
    }

    showCrossOriginFetchBlocked(url) {
        showCrossOriginPopup(url)
    }

    constructor(){
        this.initReader()
    }
    
    
    initReader(){
        let currentLocation

        document.addEventListener('DOMContentLoaded', async () => {
            const mainContainer = document.getElementById("AllDocumentsContainer");
            const mainContainerRect = mainContainer.getBoundingClientRect();
            g.adminBarHeight = mainContainerRect.top
        
            currentLocation = window.location.toString()
        
            if (currentLocation.includes('#')) {
                currentLocation = currentLocation.split('#')[0]
            }
        
            const container = document.getElementById("ui-root")
            
            addListenersToContainer(container)
        
        
            let isEmbeddedCdoc = false
            let isEmbeddedCondoc = false
            let contentString = ''
            try {
                const embeddedCdocScript = document.querySelector('#cdoc-data')
                const svg = JSON.parse(embeddedCdocScript.textContent).svg;
                if(typeof svg === 'string' && svg.trim()){
                    isEmbeddedCdoc = true
                }
            } catch {
                //do nothing
            }

            if(!isEmbeddedCdoc){
                try {
                    const embeddedCondocScript = document.querySelector('#condoc-data')
                    const main = JSON.parse(embeddedCondocScript.textContent).main;
                    if(typeof main === 'string' && main.trim()){
                        isEmbeddedCondoc = true
                    }
                } catch {
                    //do nothing
                }
            }

            if(isEmbeddedCdoc || isEmbeddedCondoc){
                // The embedded CDOC/CONDOC takes its title from the page's <title>
                const titleElement = document.createElement('title')
                titleElement.textContent = document.title
                contentString = '<html><head>' + titleElement.outerHTML + '</head><body>' + document.body.innerHTML + '</body></html>'
            }
        
        
            if(isEmbeddedCdoc || isEmbeddedCondoc){
                const {dataObject,error} = await parseStaticContent(contentString,currentLocation)
            
                if(dataObject ){
                    loadUIAndIcons()
                  
                    const fontSetId = (window.vcReaderData && window.vcReaderData.fontSet) ? window.vcReaderData.fontSet : 'default'
                    await setFontSet(fontSetId)
        
                    if(isEmbeddedCdoc){
                        await g.pdm.loadCollage(dataObject)
                    }else{
                        await g.pdm.showEmptyCondoc(dataObject)
                    }
                    dispatchReaderReady(currentLocation)
        
                    return
        
        
                }
            }
        
        
            const {hdocDataJSON, content} = getHdocJsonAndContentFromCurrentDocument()
        
            const dataObject = parseHtmlPageWithEmbeddedHDoc(currentLocation, content, hdocDataJSON)
        
            if(dataObject ){
                loadUIAndIcons()
                const fontSetId = (window.vcReaderData && window.vcReaderData.fontSet) ? window.vcReaderData.fontSet : 'default'
                await setFontSet(fontSetId)
            }
            await g.pdm.loadDocument(dataObject)
            dispatchReaderReady(currentLocation)

        });

    }


    getAssetsUrl(){
       return window.vcReaderData != null ? window.vcReaderData.assetsUrl : null
    }

    async fetchWebPage(url, options) {
        options = options || {}

        try {
            const proxyUrl = window.vcReaderData != null ? window.vcReaderData.proxyUrl : undefined
            if (!proxyUrl) throw new Error('Proxy URL not configured')

            const currentPageUrl = options.currentPageUrl
            const params = new URLSearchParams({
                source_url: currentPageUrl.split('#')[0],
                target_url: url,
            })
            if (options.isForCondoc) {
                params.set('for_condoc', '1')
            }

            const result = await fetch(proxyUrl + '?' + params)
            // The page was rendered (or cached) before the proxy was disabled.
            // From now on the reader won't try (see canFetchCrossOriginPages).
            if (result.status === 403 && result.headers.get('X-RW-Proxy-Disabled') === '1') {
                this.proxyFoundDisabled = true
                showCrossOriginPopup(url)
            }
            if (!result.ok) throw new Error('Proxy error ' + result.status)
            const text = await result.text()
            return {text, error: ''}
        } catch (e) {
            return {error: e, text: ''}
        }
    }

    executeAfterOptionalDelay(func,delay = 500){
        setTimeout(() => {
            //testing if the extension has replaced the UI. This test is only needed in this plugin.
            const titleSpan = document.getElementById(this.mainDocumentTitleSpanId)
            if(titleSpan){
                func()
            }
        },delay)
    }

    // This plugin does not persist per-visitor settings today — theme/fontSet are
    // configured site-wide by the admin and server-rendered via window.vcReaderData.
    // If that changes, implement these with window.localStorage (no message relay
    // needed here, unlike the browser extension).
    getSetting(key) {
        return Promise.resolve(undefined)
    }

    saveSetting(key, value) {
    }


    reloadPage(){}


    getCurrentThemeName() {
        const rootEl = document.getElementById('ui-root')
        if (!rootEl) return null

        for (const className of rootEl.classList) {
            if (className.startsWith('theme-')) return className.slice('theme-'.length)
        }

        return null
    }

    
    //UI additions ---------------


    getOpenCommentsInNewTabLabel(){
        return (window.vcReaderData != null && window.vcReaderData.openInNewTabCommentsLabel)
            ? window.vcReaderData.openInNewTabCommentsLabel
            : 'Open in a new tab to view comments'
    }




 
}
