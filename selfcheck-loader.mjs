/** 仅在自检进程里把指定的离线依赖根当作宿主安装目录，复用正式解析逻辑。 */
import { resolve } from 'node:path'

if (process.env.DSH_PACKAGE_ROOT) {
  process.env.DSH_INSTALL_DIR = resolve(process.env.DSH_PACKAGE_ROOT)
}
