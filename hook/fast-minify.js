// 经 node --require 预加载进 HBuilderX 编译进程,给发行打包的压缩阶段提速。
// 仅由本扩展在 fastMinify 开启且 production 模式时注入,不修改用户项目文件。
//
// vue2(webpack):JS 压缩改用 HBuilderX 自带的 esbuild 整体替换 terser(实测快
//   50 倍,产物大小相当);esbuild 不可用或要求生成 sourcemap 时,退回"terser
//   多进程"(uni-app 把 parallel 写死 false,连带 terser 单线程)。
//   逐文件先按 es5 目标压缩,个别文件本身含 ES6 语法导致 es5 目标报错时退回
//   默认目标——输入是什么语法级别输出就是什么,兼容性与 terser 直通行为一致。
// vue3(vite):vite-plugin-uni 发行默认 minify='terser'(单 worker)。这里换成
//   esbuild;项目 vite.config 显式配置过 minify 则不动。
'use strict';

const Module = require('module');
const os = require('os');
const path = require('path');

const WORKERS = Math.max(1, os.cpus().length - 1);
const patched = { terser: false, vite: false, esbuild: false };

function loadEsbuild() {
  if (!process.env.UNI_HBUILDERX_PLUGINS || process.env.SOURCEMAP === 'true') {
    return null;
  }
  try {
    return require(path.join(process.env.UNI_HBUILDERX_PLUGINS, 'uniapp-cli-vite', 'node_modules', 'esbuild'));
  } catch (e) {
    return null;
  }
}

function makeEsbuildMinifyPlugin(esbuild) {
  async function minifyOne(compilation, file) {
    const asset = compilation.assets[file];
    const src = asset.source();
    const code = typeof src === 'string' ? src : src.toString();
    let out;
    try {
      out = await esbuild.transform(code, { minify: true, target: 'es5', charset: 'ascii' });
    } catch (e) {
      try {
        out = await esbuild.transform(code, { minify: true, charset: 'ascii' });
      } catch (e2) {
        return; // 两种目标都失败则保留未压缩原文件,不让构建挂掉
      }
    }
    compilation.assets[file] = { source: () => out.code, size: () => out.code.length };
  }

  return class HbxEsbuildMinifyPlugin {
    apply(compiler) {
      compiler.hooks.compilation.tap('HbxEsbuildMinify', (compilation) => {
        const Compilation = compiler.webpack && compiler.webpack.Compilation;
        if (Compilation && compilation.hooks.processAssets) { // webpack5
          compilation.hooks.processAssets.tapPromise(
            { name: 'HbxEsbuildMinify', stage: Compilation.PROCESS_ASSETS_STAGE_OPTIMIZE_SIZE },
            (assets) => Promise.all(Object.keys(assets).filter(f => f.endsWith('.js')).map(f => minifyOne(compilation, f)))
          );
        } else { // webpack4
          compilation.hooks.optimizeChunkAssets.tapPromise('HbxEsbuildMinify', (chunks) => {
            const files = [];
            for (const chunk of chunks) {
              for (const f of chunk.files) {
                if (f.endsWith('.js')) {
                  files.push(f);
                }
              }
            }
            return Promise.all(files.map(f => minifyOne(compilation, f)));
          });
        }
      });
    }
  };
}

function wrapTerserPlugin(TerserPlugin) {
  if (TerserPlugin.__hbxFastMinify) {
    return TerserPlugin.__hbxFastMinify;
  }
  class HbxParallelTerserPlugin extends TerserPlugin {
    constructor(opts) {
      opts = Object.assign({}, opts);
      if (!opts.parallel) {
        opts.parallel = WORKERS;
      }
      super(opts);
    }
  }
  TerserPlugin.__hbxFastMinify = HbxParallelTerserPlugin;
  if (!patched.terser) {
    patched.terser = true;
    console.log('[HBX] fast-minify: terser 并行压缩 x' + WORKERS);
  }
  return HbxParallelTerserPlugin;
}

function wrapCreateBuild(exp) {
  if (exp.__hbxFastMinify) {
    return;
  }
  exp.__hbxFastMinify = true;
  const orig = exp.createBuild;
  exp.createBuild = function (options, config) {
    const res = orig.apply(this, arguments);
    const userSet = config && config.build &&
      Object.prototype.hasOwnProperty.call(config.build, 'minify');
    if (!userSet && res && res.minify === 'terser') {
      res.minify = 'esbuild';
      delete res.terserOptions;
      if (!patched.vite) {
        patched.vite = true;
        console.log('[HBX] fast-minify: 压缩器 terser -> esbuild');
      }
    }
    return res;
  };
}

const origLoad = Module._load;
Module._load = function (request, parent) {
  const exp = origLoad.apply(this, arguments);
  if (request === 'terser-webpack-plugin' && typeof exp === 'function') {
    const esbuild = loadEsbuild();
    if (esbuild) {
      if (!patched.esbuild) {
        patched.esbuild = true;
        console.log('[HBX] fast-minify: JS 压缩 terser -> esbuild');
      }
      return makeEsbuildMinifyPlugin(esbuild);
    }
    return wrapTerserPlugin(exp);
  }
  // 先按 require 路径过滤,匹配后才触碰导出对象:对任意模块探测属性会在
  // 循环依赖的半初始化导出上触发 Node 警告,污染编译输出
  if (typeof request === 'string' && /config[\\/]build(\.js)?$/.test(request)) {
    try {
      const file = Module._resolveFilename(request, parent).replace(/\\/g, '/');
      if (file.includes('vite-plugin-uni/dist/config/build') &&
          exp && typeof exp.createBuild === 'function') {
        wrapCreateBuild(exp);
      }
    } catch (e) { /* 解析失败则不处理 */ }
  }
  return exp;
};
