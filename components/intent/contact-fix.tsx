"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveBuyerContact } from "@/app/(app)/intent/actions";

/** The one thing Selryn needs from a person before it can draft. */
export function ContactFix({
  accountId,
  contact,
}: {
  accountId: string;
  contact: { id: string; name: string; position?: string | null; email?: string | null } | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState(contact?.name ?? "");
  const [position, setPosition] = useState(contact?.position ?? "");
  const [email, setEmail] = useState(contact?.email ?? "");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const result = await saveBuyerContact(accountId, contact?.id ?? null, { name, position, email });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(result.data.drafted > 0 ? "Saved. The draft is ready for you." : "Contact saved.");
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-2 sm:grid-cols-[1fr_1fr_1.4fr_auto]">
      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" aria-label="Contact name" />
      <Input value={position} onChange={(e) => setPosition(e.target.value)} placeholder="Title (optional)" aria-label="Contact title" />
      <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" aria-label="Contact email" />
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "Saving…" : "Save and draft"}
      </Button>
    </form>
  );
}
