/** A note to yourself: something to pick up next time (personal, per project; not the team's board). */
export interface Todo {
  id: number;
  text: string;
  done: boolean;
  createdAt: string;
  doneAt?: string;
  /** Set when the todo was handed to the team as a goal. */
  goalId?: string;
}
