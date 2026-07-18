import { createApp } from 'vue';
import { createPinia } from 'pinia';
import { createRouter, createWebHistory } from 'vue-router';
import './styles/theme.css';
import App from './App.vue';

const ProjectList = () => import('./views/ProjectList.vue');
const ProjectLayout = () => import('./views/ProjectLayout.vue');
const ProjectDetail = () => import('./views/ProjectDetail.vue');
const ScriptView = () => import('./views/ScriptView.vue');
const AssetView = () => import('./views/AssetView.vue');
const CanvasView = () => import('./views/CanvasView.vue');
const AgentPanel = () => import('./views/AgentPanel.vue');
const TaskRoom = () => import('./views/TaskRoom.vue');

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: ProjectList },
    {
      path: '/project/:id',
      component: ProjectLayout,
      children: [
        { path: '', component: ProjectDetail },
        { path: 'scripts', component: ScriptView },
        { path: 'assets', component: AssetView },
        { path: 'canvas', component: CanvasView },
        { path: 'agent', component: AgentPanel },
        { path: 'tasks', component: TaskRoom },
      ],
    },
  ],
});

const app = createApp(App);
app.use(createPinia());
app.use(router);
app.mount('#app');
