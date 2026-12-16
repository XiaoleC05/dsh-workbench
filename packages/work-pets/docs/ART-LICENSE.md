# 素材许可

`assets/` 和 `art/preview/` 下全部图片由 `scripts/build-assets.mjs` 从 `art/*.mjs` 源码生成，原创绘制，未使用第三方像素图、字体或角色。

许可：MIT，与代码相同，见仓库根目录 `LICENSE`。

重新生成：

```sh
node scripts/build-assets.mjs          # 写入 assets/ 与 art/preview/
node scripts/build-assets.mjs --check  # 只比对，产物过期或超预算时退出 1
```
