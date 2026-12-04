import {
  TechnicianWorkload,
  ManagerTask,
  LeadAssignmentItem,
  OpportunityItem,
  ActivityItem,
  PerformanceMetric,
} from '@/types/manager';
import { appConfigApiService } from '@/services/extendedApiService';
import { taskApiService } from '@/services/taskApiService';

const INITIAL_TECHNICIANS: TechnicianWorkload[] = [
  {
    id: 'tech_01',
    name: 'Tariq Mansour',
    role: 'Senior HVAC Field Engineer',
    avatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=120',
    status: 'On Field',
    assignedTasks: 4,
    completedToday: 2,
    capacityPercentage: 85,
    currentLocation: 'Mussafah Zone 12, Abu Dhabi',
    specialization: 'Commercial Chillers & VRF',
    phone: '+971 50 123 4567',
  },
  {
    id: 'tech_02',
    name: 'Zayed Al Qasimi',
    role: 'HVAC Maintenance Specialist',
    avatar: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=120',
    status: 'Available',
    assignedTasks: 2,
    completedToday: 3,
    capacityPercentage: 45,
    currentLocation: 'Khalidiya Hub, Abu Dhabi',
    specialization: 'Preventive AMC & Duct Cleaning',
    phone: '+971 55 987 6543',
  },
  {
    id: 'tech_03',
    name: 'Bilal Ahmed',
    role: 'Automation & Controls Tech',
    avatar: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=120',
    status: 'Overloaded',
    assignedTasks: 6,
    completedToday: 1,
    capacityPercentage: 98,
    currentLocation: 'Al Reem Island, Sector 4',
    specialization: 'BMS & Smart Thermostat Systems',
    phone: '+971 52 456 7890',
  },
  {
    id: 'tech_04',
    name: 'Imran Shah',
    role: 'Field Service Technician',
    avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120',
    status: 'Available',
    assignedTasks: 1,
    completedToday: 4,
    capacityPercentage: 30,
    currentLocation: 'Hamdan Street Centre',
    specialization: 'Package Units & Split AC',
    phone: '+971 56 345 6789',
  },
  {
    id: 'tech_05',
    name: 'Hamza Farooq',
    role: 'Site Inspection Lead',
    avatar: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=120',
    status: 'On Field',
    assignedTasks: 3,
    completedToday: 2,
    capacityPercentage: 70,
    currentLocation: 'Yas Island Commercial Zone',
    specialization: 'Energy Audits & Site Survey',
    phone: '+971 54 876 5432',
  },
];

const INITIAL_TASKS: ManagerTask[] = [];

const INITIAL_OPPORTUNITIES: OpportunityItem[] = [];

const INITIAL_ACTIVITIES: ActivityItem[] = [];

export const managerMockService = {
  async getTechnicians(): Promise<TechnicianWorkload[]> {
    try {
      const saved = await appConfigApiService.getConfig<TechnicianWorkload[]>('crm_manager_technicians');
      if (Array.isArray(saved) && saved.length > 0) return saved;
    } catch (e) {
      console.error(e);
    }
    return INITIAL_TECHNICIANS;
  },

  async getTasks(): Promise<ManagerTask[]> {
    try {
      const saved = await appConfigApiService.getConfig<ManagerTask[]>('crm_manager_tasks');
      if (Array.isArray(saved)) return saved;
    } catch (e) {
      console.error(e);
    }
    return INITIAL_TASKS;
  },

  async assignTask(task: Omit<ManagerTask, 'id'>): Promise<ManagerTask> {
    const tasks = await this.getTasks();
    const newTask: ManagerTask = {
      ...task,
      id: `TSK-${Math.floor(1000 + Math.random() * 9000)}`,
    };
    const updated = [newTask, ...tasks];
    try {
      await taskApiService.createTask({
        title: (task as any).title || newTask.id,
        description: (task as any).description || '',
        priority: (task as any).priority || 'Medium',
        status: 'Pending',
      } as any);
      await appConfigApiService.setConfig('crm_manager_tasks', updated, 'manager');
    } catch (e) {
      console.error(e);
    }
    return newTask;
  },

  async getOpportunities(): Promise<OpportunityItem[]> {
    return INITIAL_OPPORTUNITIES;
  },

  async getActivities(): Promise<ActivityItem[]> {
    return INITIAL_ACTIVITIES;
  },

  async getPerformanceMetrics(): Promise<PerformanceMetric[]> {
    return [
      {
        title: 'Team SLA Compliance',
        value: '94.8%',
        target: '95.0%',
        growth: '+3.2%',
        isPositive: true,
        period: 'This Month',
      },
      {
        title: 'Avg Task Turnaround',
        value: '3.4 hrs',
        target: '4.0 hrs',
        growth: '-18%',
        isPositive: true,
        period: 'vs Last Month',
      },
      {
        title: 'Active Workload Capacity',
        value: '72.5%',
        target: '80.0%',
        growth: 'Balanced',
        isPositive: true,
        period: '5 Field Techs',
      },
      {
        title: 'Deals in Pipeline',
        value: 'AED 950K',
        target: 'AED 800K',
        growth: '+18.7%',
        isPositive: true,
        period: 'Q3 2026',
      },
    ];
  },
};
