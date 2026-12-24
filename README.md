# LPCI-CareRent 康护租联 · 在线演示

长护险康复辅助器具租赁管理平台的**前端演示工作台**（零依赖静态 SPA，纯演示数据）。

- 在线演示：https://tonytaooo.github.io/lpci-care-rent-demo/
- 角色：右上角可切换 中心主任 / 评估师 / 客服受理 / 仓管配送 / 财务 / 监管查看，体验「建档→评估→审核→签约→配送→计费→维保→退租→结算」全流程闭环与越权拦截。
- 数据：浏览器 localStorage 本地合成（固定种子），可在「系统设置-重置演示数据」一键还原；不含任何真实个人信息。
- 本地运行：`cd app && python3 -m http.server 3000` 后访问 http://localhost:3000 。

> 本仓库仅公开演示代码；产品需求/设计/测试文档见私有仓库（lpci-care-rent）。
