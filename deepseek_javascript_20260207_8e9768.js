// friction-tracker.js - Production Ready
(function() {
    'use strict';
    
    const VERSION = '1.0.0';
    const BATCH_SIZE = 10;
    const BATCH_TIMEOUT = 5000; // 5 seconds
    const RAGE_CLICK_THRESHOLD = 3;
    const RAGE_CLICK_WINDOW = 2000; // 2 seconds
    
    class FrictionTracker {
        constructor(apiKey, options = {}) {
            this.apiKey = apiKey;
            // 🔥 THIS IS YOUR ENDPOINT - UPDATE THIS!
            this.endpoint = options.endpoint || 'https://YOUR-PROJECT-ID.supabase.co/functions/v1/ingest-events';
            this.debug = options.debug || false;
            
            this.events = [];
            this.flushTimeout = null;
            this.clickMap = new Map();
            this.sessionId = this.generateSessionId();
            
            this.init();
        }
        
        generateSessionId() {
            return 'session_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
        }
        
        init() {
            this.bindEvents();
            this.log('Friction Tracker v' + VERSION + ' loaded');
        }
        
        bindEvents() {
            // Click detection
            document.addEventListener('click', (e) => {
                this.handleClick(e);
            }, true);
            
            // Clean up on page unload
            window.addEventListener('beforeunload', () => {
                this.flushEvents();
            });
        }
        
        handleClick(event) {
            const element = event.target;
            const now = Date.now();
            const elementPath = this.getElementPath(element);
            
            // RAGE CLICK DETECTION
            const clicks = this.clickMap.get(elementPath) || [];
            clicks.push(now);
            
            // Keep only recent clicks
            const recentClicks = clicks.filter(time => now - time < RAGE_CLICK_WINDOW);
            this.clickMap.set(elementPath, recentClicks);
            
            if (recentClicks.length >= RAGE_CLICK_THRESHOLD) {
                this.trackEvent('rage_click', {
                    element: elementPath,
                    click_count: recentClicks.length,
                    text: element.textContent?.substring(0, 100) || '',
                    tag: element.tagName,
                    position: { x: event.clientX, y: event.clientY },
                    url: window.location.href,
                    timestamp: new Date().toISOString()
                });
                
                // Clear after detection
                this.clickMap.delete(elementPath);
            }
        }
        
        getElementPath(element) {
            if (!element || !element.tagName) return 'unknown';
            
            const path = [];
            let current = element;
            
            for (let i = 0; i < 10 && current && current !== document; i++) {
                let selector = current.tagName.toLowerCase();
                
                if (current.id) {
                    selector += '#' + current.id;
                    path.unshift(selector);
                    break;
                } else {
                    // Add class
                    if (current.className && typeof current.className === 'string') {
                        const classes = current.className.split(' ').filter(c => c).join('.');
                        if (classes) selector += '.' + classes;
                    }
                    
                    // Add nth-child
                    const parent = current.parentElement;
                    if (parent) {
                        const siblings = Array.from(parent.children);
                        const index = siblings.indexOf(current) + 1;
                        if (siblings.length > 1) {
                            selector += ':nth-child(' + index + ')';
                        }
                    }
                    
                    path.unshift(selector);
                    current = parent;
                }
            }
            
            return path.length > 0 ? path.join(' > ') : 'body';
        }
        
        trackEvent(type, data) {
            const event = {
                type: type,
                data: data,
                timestamp: data.timestamp || new Date().toISOString()
            };
            
            this.events.push(event);
            this.log('Event tracked:', type, data);
            
            // Auto-flush
            if (this.events.length >= BATCH_SIZE) {
                this.flushEvents();
            } else if (!this.flushTimeout) {
                this.flushTimeout = setTimeout(() => this.flushEvents(), BATCH_TIMEOUT);
            }
        }
        
        async flushEvents() {
            if (this.events.length === 0) return;
            
            if (this.flushTimeout) {
                clearTimeout(this.flushTimeout);
                this.flushTimeout = null;
            }
            
            const eventsToSend = [...this.events];
            this.events = [];
            
            try {
                const response = await fetch(this.endpoint, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-API-Key': this.apiKey
                    },
                    body: JSON.stringify({ events: eventsToSend })
                });
                
                if (!response.ok) {
                    throw new Error(`HTTP ${response.status}`);
                }
                
                const result = await response.json();
                this.log('Events sent:', result);
            } catch (error) {
                this.log('Failed to send events:', error);
                // Requeue for retry
                this.events.unshift(...eventsToSend);
            }
        }
        
        log(...args) {
            if (this.debug) {
                console.log('[FrictionTracker]', ...args);
            }
        }
    }
    
    // Global setup
    window.FrictionFinder = {
        init: function(apiKey, options) {
            if (!window._frictionTracker) {
                window._frictionTracker = new FrictionTracker(apiKey, options);
            }
            return window._frictionTracker;
        },
        
        trackCustom: function(type, data) {
            if (window._frictionTracker) {
                window._frictionTracker.trackEvent(type, data);
            }
        },
        
        forceFlush: function() {
            if (window._frictionTracker) {
                window._frictionTracker.flushEvents();
            }
        }
    };
    
    // Auto-initialize if script has data attributes
    if (document.currentScript && document.currentScript.dataset.apiKey) {
        const apiKey = document.currentScript.dataset.apiKey;
        const options = {
            endpoint: document.currentScript.dataset.endpoint,
            debug: document.currentScript.dataset.debug === 'true'
        };
        window.FrictionFinder.init(apiKey, options);
    }
})();