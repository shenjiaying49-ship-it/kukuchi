# 库库吃 KukuChi

库库吃是一个以家中食材库存为依据的膳食管理原型。小库 Agent 接收文字、订单截图或语音转写，整理可核对的食材。用户确认实际余量后，系统按库存、人数、忌口、厨具和外食安排生成一周食谱。

[手机外框演示网站](https://shenjiaying49-ship-it.github.io/kukuchi/demo/?v=0.3.3) · [打开带配图的示例冰箱](https://shenjiaying49-ship-it.github.io/kukuchi/?v=0.3.3#demo-kitchen) · [打开我的冰箱](https://shenjiaying49-ship-it.github.io/kukuchi/?v=0.3.3) · [项目 ZIP](https://github.com/shenjiaying49-ship-it/kukuchi/releases/latest) · [Agent 实现与验证](docs/agent.md)

## 在线演示

手机外框演示页可直接操作，默认装入 24 项示例食材和双人食谱。桌面浏览器可用页顶按钮切换全屏。

1. 打开「示例冰箱」，即可查看 24 项已配图的食材和预排好的一周食谱。在「我的冰箱」也可以手动录入或补充示例。
2. 进入「小库 AI」，输入「加两个番茄」，核对余量后点「确认入库」。
3. 在一周食谱里选用餐人数，再点生成或重新排餐。2–3 人餐最多两道菜，4 人及以上最多三道，份量按总人数分配。
4. 查看当天和每餐的热量、蛋白质、碳水和脂肪。确认吃过后按实际用量重新估算。 多人餐的每道菜都展示对应配图。

公开网页用当前浏览器保存库存和食谱。网页版语音取决于浏览器转写能力。课堂演示所用的订单截图识别在 macOS 本机通过 Apple Vision 运行。

营养数值以菜谱中有用量的食材估算。按个、片或毫升登记的食材使用参考重量，成品使用代表性样本。当天汇总覆盖已吃及食材齐全的在家用餐，按整份合计。[USDA FoodData Central](https://fdc.nal.usda.gov/download-datasets/) · [香港消委会牛筋丸样本](https://www.consumer.org.hk/f/article_tab/407055/422794/543-meatballs-table-003.pdf) · [Cookidoo 鲅鱼水饺参考配方](https://cn.web.production-cn.cookidoo.tmecosys.cn/recipes/recipe/zh-Hans-CN/r754421)

## 本地运行

安装 Node.js 20 或更新版本，在解压后的项目根目录运行：

~~~sh
node 预览网页.cjs
~~~

打开 [http://127.0.0.1:8765/](http://127.0.0.1:8765/)。 [本机手机演示](http://127.0.0.1:8765/demo/)也可在浏览器打开。macOS 安装命令行开发工具后，服务可准备本机 Vision OCR。用 [合成订单](demo/sample-order.png) 演示识别和入库。浏览器也可以直接打开「网页/index.html」，使用文字输入和排餐原型。

微信开发者工具可导入「小程序」目录。截图、本机服务、可选云端图片识别和录音转写，以及测试 AppID 的配置见[运行说明](运行小程序.md)。

要生成静态在线版，可运行 `node 网页/生成在线版.cjs <部署目录>`。部署版独立加载配图，项目包里的本地网页仍可直接打开。

## 复现验证

~~~sh
node --test 验证排餐.cjs
~~~

当前版本的 39 项测试覆盖网页和小程序的库存、排餐约束、外食状态及 Agent 输入。合成订单演示先备 170 克面条，再将截图里识别的 6 个鸡蛋核对为 4 个。确认后得到两餐番茄鸡蛋面，另外 19 餐显示待安排。[实际运行截图](demo/verified-weekly-plan.png)
