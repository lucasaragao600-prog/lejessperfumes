import { Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { useDefinirFinanceiro, useFinanceiro } from "@/hooks/useFinanceiro";

/** Botão de quem gerencia a visibilidade de investimento e lucro (decisão validada no servidor). */
export default function ControleFinanceiro() {
  const fin = useFinanceiro();
  const definir = useDefinirFinanceiro();
  if (!fin.gerencia) return null;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button className="btn-secondary px-3 py-1.5 text-[11px] flex items-center gap-1.5" aria-label="Investimento e lucro">
          {fin.visivel ? <Eye size={13} /> : <EyeOff size={13} />}
          Investimento e lucro
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 space-y-3">
        <p className="text-xs font-semibold text-foreground">Quem vê investimento e lucro</p>
        {fin.usuarios.map((u) => (
          <label key={u.user_id} className="flex items-center justify-between gap-3 text-xs text-foreground">
            <span>{u.eu ? "Meu usuário" : u.nome}</span>
            <Switch
              checked={u.visivel}
              disabled={definir.isPending}
              aria-label={u.eu ? "Meu usuário" : u.nome}
              onCheckedChange={(v) =>
                definir.mutate({ userId: u.user_id, visivel: v }, {
                  onSuccess: () => toast.success(v ? "Valores visíveis" : "Valores escondidos"),
                  onError: (e) => toast.error((e as Error).message || "Não foi possível alterar."),
                })
              }
            />
          </label>
        ))}
        <p className="text-[10px] text-muted-foreground">Os demais usuários não veem esses valores.</p>
      </PopoverContent>
    </Popover>
  );
}
