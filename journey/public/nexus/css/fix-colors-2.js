const fs = require('fs');
const path = '/Users/jimmyfranz/Desktop/nexus/public/nexus/css/nexus-ui.css';
let css = fs.readFileSync(path, 'utf8');

// Replace any remaining #fff or #ffffff used as text color or mixing color for text with var(--md-sys-color-on-surface)
css = css.replace(/(color|border-color|background|stroke|fill):\s*([^;]+);/g, (match, prop, value) => {
    let newVal = value;
    
    // Replace light colors used for text and outlines with the dark text color
    newVal = newVal.replace(/#(?:fff|ffffff|f4f8fc|cee2ff|b0ecff|d4b9ff)/gi, 'var(--md-sys-color-on-surface)');
    
    // Replace rgba white with rgba black (for shadows/overlays)
    newVal = newVal.replace(/rgba\(\s*255\s*,\s*255\s*,\s*255\s*,/g, 'rgba(0, 0, 0,');
    
    if (newVal !== value) {
        return `${prop}: ${newVal};`;
    }
    return match;
});

// Write it back
fs.writeFileSync(path, css);
console.log('nexus-ui.css updated successfully round 2.');
