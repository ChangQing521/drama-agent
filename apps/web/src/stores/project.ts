import { defineStore } from 'pinia';
import { ref } from 'vue';

import { getProjects, createProject, deleteProject } from '@/api/client';

// Raw DB row shape (snake_case) returned by the server.
// TODO: Add server-side camelCase conversion and use Project directly.
interface RawProject {
  id: string;
  name: string;
  description: string | null;
  cover_image: string | null;
  aspect_ratio: '16:9' | '9:16' | '1:1';
  metadata: string;
  create_time: number;
  update_time: number;
}

export const useProjectStore = defineStore('project', () => {
  const projects = ref<RawProject[]>([]);
  const loading = ref(false);

  async function fetchProjects() {
    loading.value = true;
    try {
      projects.value = (await getProjects()) as RawProject[];
    } finally {
      loading.value = false;
    }
  }

  async function addProject(name: string, description?: string) {
    const project = (await createProject({ name, description })) as RawProject;
    projects.value.unshift(project);
    return project;
  }

  async function removeProject(id: string) {
    await deleteProject(id);
    projects.value = projects.value.filter((p) => p.id !== id);
  }

  return { projects, loading, fetchProjects, addProject, removeProject };
});
