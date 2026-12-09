import type { ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { api, errorText, type Category, type Item } from "../../lib/api";
import { ItemRow, itemMeta } from "./ItemRow";

/** The undated queue, reorderable by drag & drop (touch + mouse + keyboard). */
export function SortableQueue({ items, category }: { items: Item[]; category: Category }) {
  const queryClient = useQueryClient();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const reorder = useMutation({
    mutationFn: (ids: number[]) => api.reorderItems(category.id, ids),
    onError: (error) => {
      toast.error(errorText(error));
      queryClient.invalidateQueries({ queryKey: ["items"] });
    },
  });

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = items.findIndex((i) => i.id === active.id);
    const to = items.findIndex((i) => i.id === over.id);
    const next = arrayMove(items, from, to);

    // optimistic: rewrite positions in the cache so the list updates instantly
    queryClient.setQueryData<Item[]>(["items"], (all) =>
      all?.map((it) => {
        const idx = next.findIndex((n) => n.id === it.id);
        return idx === -1 ? it : { ...it, position: idx + 1 };
      }),
    );
    reorder.mutate(next.map((i) => i.id));
  };

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
        <ul className="flex flex-col gap-3">
          {items.map((item, index) => (
            <SortableRow key={item.id} id={item.id}>
              {(handle) => (
                <ItemRow item={item} category={category} meta={itemMeta.queue(item, index)} handle={handle} />
              )}
            </SortableRow>
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}

function SortableRow({ id, children }: { id: number; children: (handle: ReactNode) => ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });

  const handle = (
    <button
      type="button"
      ref={setActivatorNodeRef}
      {...attributes}
      {...listeners}
      aria-label="اسحب عشان تغيّر الترتيب"
      className="-my-1 shrink-0 cursor-grab touch-none self-center rounded-lg px-1 text-xl text-stone-300 hover:text-stone-500 active:cursor-grabbing"
    >
      ⠿
    </button>
  );

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={isDragging ? "relative z-10 scale-[1.02] opacity-90 shadow-lg" : ""}
    >
      {children(handle)}
    </div>
  );
}
