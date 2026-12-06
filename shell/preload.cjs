'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// 渲染层能接触到的全部系统能力，限定在这几个白名单方法里
contextBridge.exposeInMainWorld('tankShell', {
  // 滚轮缩放：把增量交给主进程调整窗口尺寸
  zoom(deltaY) {
    ipcRenderer.send('tank:zoom', deltaY);
  },
  // 外壳推送的设置变更
  onState(cb) {
    ipcRenderer.on('tank:state', (_e, state) => cb(state));
  },
  // 全局快捷键投喂：坐标为窗口内的 CSS 像素
  onFeed(cb) {
    ipcRenderer.on('tank:feed', (_e, x, y) => cb(x, y));
  },
  // 换水：主进程托盘菜单或全局快捷键触发
  onWaterChange(cb) {
    ipcRenderer.on('tank:water-change', () => cb());
  },
  // 渲染层上报运行时状态（水质、昼夜），供托盘菜单显示
  runtime(data) {
    ipcRenderer.send('tank:runtime', data);
  },
  // 在鱼缸内弹出主进程菜单
  contextMenu() {
    ipcRenderer.send('tank:context-menu');
  },
  // 开始拖动窗口：主进程接管后续位移
  dragStart() {
    ipcRenderer.send('tank:drag-start');
  },
  // 结束拖动，返回这次是否真的移动过（用来区分拖动与点击投喂）
  dragEnd() {
    return ipcRenderer.invoke('tank:drag-end');
  },
  // 窗口显隐：隐藏时渲染层可以停掉绘制
  onVisibility(cb) {
    ipcRenderer.on('tank:visibility', (_e, visible) => cb(visible));
  },
  // 首次提示已经展示过，记住这个状态
  hintShown() {
    ipcRenderer.send('tank:hint-shown');
  },
  // 渲染层就绪后主动要一次当前配置
  ready() {
    ipcRenderer.send('tank:ready');
  },
});
