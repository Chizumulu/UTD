// Conservative deployment-only minification. Source files are never changed.
import { minify } from 'terser';
import postcss from 'postcss';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

// Keep data.js byte-identical for publication receipts. Leave analytics,
// service workers, push and optional feature scripts outside this first pass.
export const JS_FILES = ['app.js', 'a11y.js', 'lang-ny.js'];
export const CSS_FILES = ['style.css'];

export async function minifyJs(source) {
  const result = await minify(source, {
    compress: false,
    mangle: false,
    module: false,
    toplevel: false,
    format: { comments: /^!|@license|@preserve/i, ascii_only: false, semicolons: true }
  });
  if (typeof result.code !== 'string' || !result.code.length) throw Error('Empty minified JavaScript');
  return result.code;
}

// Only change parser-owned formatting. Preserve all selectors, declaration
// values, at-rule parameters, cascade order, and comments (including licenses).
// Check the complete parsed tree, ignoring formatting metadata only.
export function cssSignature(css) {
  function visit(node) {
    const {type,selector,name,params,prop,value,important,text,nodes}=node;
    return {type,selector,name,params,prop,value,important,text,nodes:nodes?.map(visit)};
  }
  return JSON.stringify(visit(typeof css === 'string' ? postcss.parse(css) : css));
}
export async function minifyCss(source) {
  const root=postcss.parse(source);
  root.walk(node=>{
    // Raw selector/value/params representations may include meaningful tokens.
    // Do not touch them, custom-property values, or comment text.
    if(typeof node.raws.before==='string' && /^\s*$/.test(node.raws.before))node.raws.before='';
    if(typeof node.raws.after==='string' && /^\s*$/.test(node.raws.after))node.raws.after='';
    if(node.type==='decl' && /^\s*:\s*$/.test(node.raws.between||''))node.raws.between=':';
    if((node.type==='rule'||node.type==='atrule') && /^\s+$/.test(node.raws.between||''))node.raws.between='';
  });
  root.raws.after='';
  const css=root.toString();
  if (!css.length || cssSignature(css)!==cssSignature(source)) throw Error('CSS structural integrity check failed');
  return css;
}

// Run only on the published main sheet, after feature splitting and the
// formatting check. PostCSS exposes standalone comments as separate nodes.
// Strings, selectors, custom properties and other token streams stay intact.
export function compactShippedStyles(css) {
  const root = postcss.parse(css);
  root.walkComments(note => {
    // Keep attribution, tooling directives, hacks and empty separators.
    const value = note.text.trim();
    if (!value || /^[!#@*\\/]/.test(value) ||
        /copyright|copyleft|licen[cs]e|@preserve|\bSPDX\b|\bMIT\b|\(c\)|©|https?:|저작권|라이[센선]스|sourceURL|sourceMappingURL|stylelint|autoprefixer|postcss|prettier|cssnano|purgecss/i.test(value)) return;
    note.remove();
  });
  const result = root.toString();
  if (cssSignature(result) !== cssSignature(root)) throw Error('Shipped CSS changed during serialization');
  return result;
}

export async function minifyPagesAssets(output, { compactStyles = false } = {}) {
  const results = [];
  for (const [files,transform] of [[JS_FILES,minifyJs],[CSS_FILES,minifyCss]]) {
    for (const file of files) {
      const path = join(output,file);
      const original = readFileSync(path,'utf8');
      const formatted = await transform(original);
      const optimized = compactStyles && file === 'style.css' ? compactShippedStyles(formatted) : formatted;
      const before = Buffer.byteLength(original), after = Buffer.byteLength(optimized);
      const gzipBefore = gzipSync(original).length, gzipAfter = gzipSync(optimized).length;
      const applied = after < before && gzipAfter <= gzipBefore;
      if (applied) writeFileSync(path,optimized);
      results.push({file,before,after:applied?after:before,gzipBefore,gzipAfter:applied?gzipAfter:gzipBefore,applied});
    }
  }
  console.log('Pages minification (bytes): '+JSON.stringify(results));
  return results;
}
