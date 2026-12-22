CREATE TABLE public.player_snapshots (
 id boolean PRIMARY KEY DEFAULT true CHECK (id = true),
 players jsonb NOT NULL DEFAULT '[]'::jsonb,
 received_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.player_snapshots TO anon, authenticated;
GRANT ALL ON public.player_snapshots TO service_role;
ALTER TABLE public.player_snapshots ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public snapshot reads" ON public.player_snapshots FOR SELECT TO anon, authenticated USING (true);
CREATE FUNCTION public.replace_player_snapshot(new_players jsonb) RETURNS timestamptz LANGUAGE plpgsql SET search_path = public AS $$
DECLARE receipt timestamptz;
BEGIN
 INSERT INTO public.player_snapshots(id, players, received_at) VALUES (true, new_players, clock_timestamp())
 ON CONFLICT (id) DO UPDATE SET players = EXCLUDED.players, received_at = clock_timestamp()
 RETURNING received_at INTO receipt;
 RETURN receipt;
END;
$$;
REVOKE ALL ON FUNCTION public.replace_player_snapshot(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.replace_player_snapshot(jsonb) TO service_role;