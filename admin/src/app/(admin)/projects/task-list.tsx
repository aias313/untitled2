import { fmtDate, today } from "@/lib/util";
import { Badge, BizDot } from "@/components/ui";
import { AutoSubmitSelect } from "@/components/client";
import { deleteTask, setTaskStatus } from "./actions";

type Task = { id: number; title: string; status: string; priority: string; dueDate: string | null; businessId: number };

export function TaskList({ tasks, project, biz }: {
  tasks: (Task & { projectName?: string | null })[];
  project?: boolean;
  biz?: Map<number, { shortName: string; color: string }>;
}) {
  const t = today();
  return (
    <table className="table">
      <tbody>
        {tasks.map((task) => (
          <tr key={task.id} className={task.status === "done" ? "opacity-60" : ""}>
            <td className="w-32">
              <form action={setTaskStatus.bind(null, task.id)}>
                <AutoSubmitSelect name="status" defaultValue={task.status} className="input py-1 text-xs">
                  <option value="todo">To do</option><option value="doing">Doing</option><option value="done">Done</option>
                </AutoSubmitSelect>
              </form>
            </td>
            <td>
              <span className={task.status === "done" ? "line-through" : "font-medium"}>{task.title}</span>
              {project && task.projectName && <div className="text-xs text-muted">{task.projectName}</div>}
            </td>
            <td>{biz && <BizDot biz={biz.get(task.businessId)} />}</td>
            <td>{task.priority === "high" && <Badge>high</Badge>}</td>
            <td className={task.dueDate && task.dueDate < t && task.status !== "done" ? "font-medium text-red-700" : "text-muted"}>{task.dueDate ? fmtDate(task.dueDate) : ""}</td>
            <td className="w-8 text-right">
              <form action={deleteTask.bind(null, task.id)}><button className="text-muted hover:text-red-700" title="Delete">×</button></form>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
