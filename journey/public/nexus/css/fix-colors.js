const fs = require('fs');
const path = '/Users/jimmyfranz/Desktop/nexus/public/nexus/css/nexus-ui.css';
let css = fs.readFileSync(path, 'utf8');

// Replace hardcoded white text colors with on-surface
css = css.replace(/color:\s*#(?:fff|ffffff|f4f8fc|cee2ff|b0ecff|d4b9ff);\s*/gi, 'color: var(--md-sys-color-on-surface);');

// Replace color-mix with white text
css = css.replace(/color:\s*color-mix\(in srgb,\s*#(?:fff|ffffff)\s+\d+%,\s*transparent\);\s*/gi, 'color: var(--md-sys-color-on-surface-variant);');

// Replace white borders
css = css.replace(/border-color:\s*color-mix\(in srgb,\s*#(?:fff|ffffff)\s+\d+%,\s*transparent\);\s*/gi, 'border-color: var(--md-sys-color-outline-variant);');
css = css.replace(/border(?:-top|-bottom|-left|-right)?:\s*1px\s+solid\s+rgba\(255,\s*255,\s*255,\s*0\.\d+\);\s*/gi, match => match.replace(/rgba\(255,\s*255,\s*255,\s*0\.\d+\)/, 'var(--md-sys-color-outline-variant)'));

// Replace hover states that add white backgrounds with a dark overlay
css = css.replace(/background:\s*color-mix\(in srgb,\s*#(?:fff|ffffff)\s+(\d+)%,\s*transparent\);\s*/gi, (match, p1) => {
    return `background: color-mix(in srgb, var(--md-sys-color-on-surface) ${p1}%, transparent);`;
});

// Replace rgba white backgrounds
css = css.replace(/background:\s*rgba\(255,\s*255,\s*255,\s*0\.\d+\);\s*/gi, 'background: color-mix(in srgb, var(--md-sys-color-on-surface) 10%, transparent);');

// Shadows (elevation)
css = css.replace(/rgba\(255,\s*255,\s*255,\s*0\.\d+\)/gi, 'rgba(0,0,0,0.1)');

fs.writeFileSync(path, css);
console.log('nexus-ui.css updated successfully.');
