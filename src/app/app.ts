import { Component, signal, computed, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';

export type Category =
  | 'urgent'
  | 'important'
  | 'today'
  | 'tomorrow'
  | 'upcomming'
  | 'completed';

interface Task {
  title: string;
  completed: boolean;
  createdAt: Date;
  dueDate?: string;
  category: Category;
  previousCategory?: Category;
  editing: boolean;
  color: string;  
  archived?: boolean;
}


@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './app.html',
  styleUrls: ['./app.css']
})
export class App implements OnInit, OnDestroy {

  categories: Category[] = [
    
    'important',
    'today',
    'urgent',
    'tomorrow',
    'upcomming',
    'completed'
  ];

  newTask = signal('');
  dueDate = signal('');
  category = signal<Category>('today');
  search = signal('');

  showCompleted = signal(true);

  tasks = signal<Task[]>([]);

  // UNDO / REDO
  history: Task[][] = [];
  future: Task[][] = [];

  draggedTask?: Task;

  ngOnInit() {
    const saved = localStorage.getItem('tasks');
    if (saved) {
      this.tasks.set(JSON.parse(saved).map((t: any) => ({
        ...t,
        createdAt: new Date(t.createdAt)
      })));
    }

    window.addEventListener('keydown', this.keyHandler);
  }

  ngOnDestroy() {
    window.removeEventListener('keydown', this.keyHandler);
  }
getCategoryColor(category: Category): string {
  switch(category) {
    case 'urgent': return '#e53935';
    case 'important': return '#fb8c00';
    case 'today': return '#fdd835';
    case 'tomorrow': return '#1e88e5';
    case 'upcomming': return '#0cddf0';
    case 'completed': return '#00c853';
    default: return '#0d6efd'; // fallback
  }
}

  // ================= CORE =================

  addTask() {
    if (!this.newTask().trim()) return;

    this.snapshot();

    this.tasks.update(t => [
      {
        title: this.newTask(),
        completed: false,
        createdAt: new Date(),
        dueDate: this.dueDate(),
        category: this.category(),
        editing: false,
        color: '#0d6efd'
      },
      ...t
    ]);

    this.resetInput();
    this.persist();
  }

  editTask(task: Task) {
    task.editing = true;
    this.refresh();
  }

  saveTask(task: Task) {
    this.snapshot();

    task.editing = false;

    if (task.completed && task.category !== 'completed') {
      task.previousCategory = task.category;
      task.category = 'completed';
    }

    if (!task.completed && task.category === 'completed') {
      task.category = task.previousCategory ?? 'today';
    }

    this.persist();
  }

  deleteTask(task: Task) {
    this.snapshot();
    this.tasks.update(t => t.filter(x => x !== task));
    this.persist();
  }

  toggleComplete(task: Task) {
    this.snapshot();

    if (!task.completed) {
      task.previousCategory = task.category;
      task.category = 'completed';
      task.completed = true;
    } else {
      task.category = task.previousCategory ?? 'today';
      task.completed = false;
    }

    this.persist();
  }
setCategory(value: string) {
  if (this.categories.includes(value as Category)) {
    this.category.set(value as Category);
  }
}

  // ================= DRAG & DROP =================

  onDragStart(task: Task) {
    this.draggedTask = task;
  }

  onDrop(category: Category) {
    if (!this.draggedTask) return;

    this.snapshot();

    if (category === 'completed') {
      this.toggleComplete(this.draggedTask);
    } else {
      this.draggedTask.category = category;
      this.draggedTask.completed = false;
    }

    this.draggedTask = undefined;
    this.persist();
  }

  // ================= FILTER =================

  tasksByCategory(cat: Category) {
    return computed(() =>
      this.tasks()
        .filter(t =>
          t.category === cat &&
          !t.archived &&
          (cat !== 'completed' || this.showCompleted()) &&
          t.title.toLowerCase().includes(this.search().toLowerCase())
        )
    );
  }

  // ================= UNDO / REDO =================

  snapshot() {
    this.history.push(JSON.parse(JSON.stringify(this.tasks())));
    if (this.history.length > 50) this.history.shift();
    this.future = [];
  }

  undo() {
    if (!this.history.length) return;
    this.future.push(this.tasks());
    this.tasks.set(this.history.pop()!);
    this.persist(false);
  }

  redo() {
    if (!this.future.length) return;
    this.history.push(this.tasks());
    this.tasks.set(this.future.pop()!);
    this.persist(false);
  }

  // ================= EXPORT =================

  exportCSV() {
    const rows = [
      ['Title', 'Category', 'Completed', 'Due Date', 'Created At']
    ];

    this.tasks().forEach(t => {
      rows.push([
        t.title,
        t.category,
        t.completed ? 'Yes' : 'No',
        t.dueDate ?? '',
        t.createdAt.toISOString()
      ]);
    });

    const csv = rows.map(r => r.join(',')).join('\n');
    this.download(csv, 'tasks.csv', 'text/csv');
  }

  exportPDF() {
    const text = this.tasks()
      .map(t => `${t.title} | ${t.category} | ${t.completed ? '✔' : ''}`)
      .join('\n');

    this.download(text, 'tasks.txt', 'text/plain');
  }

  // ================= UTIL =================

  isOverdue(task: Task) {
    if (!task.dueDate || task.completed) return false;
    return new Date(task.dueDate) < new Date();
  }

  persist(saveHistory = true) {
    localStorage.setItem('tasks', JSON.stringify(this.tasks()));
  }

  refresh() {
    this.tasks.update(t => [...t]);
  }

  resetInput() {
    this.newTask.set('');
    this.dueDate.set('');
    this.category.set('today');
  }

  download(data: string, name: string, type: string) {
    const blob = new Blob([data], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
  }

  keyHandler = (e: KeyboardEvent) => {
    if (e.ctrlKey && e.key === 'z') this.undo();
    if (e.ctrlKey && e.key === 'y') this.redo();
    if (e.ctrlKey && e.key === 'Enter') this.addTask();
    if (e.key === 'Escape') {
      this.tasks.update(t => {
        t.forEach(x => x.editing = false);
        return [...t];
      });
    }
  };
}
