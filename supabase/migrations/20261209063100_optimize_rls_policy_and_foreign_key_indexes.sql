DROP POLICY IF EXISTS "Users can only log their own actions" ON public.access_key_logs;
CREATE POLICY "Users can only log their own actions"
  ON public.access_key_logs
  FOR INSERT TO authenticated
  WITH CHECK (actor = (SELECT auth.uid()));

CREATE INDEX IF NOT EXISTS dgbot_group_help_handoffs_guide_id_idx
  ON public.dgbot_group_help_handoffs (guide_id);
CREATE INDEX IF NOT EXISTS vextro_scheduled_posts_post_id_idx
  ON public.vextro_scheduled_posts (post_id);

NOTIFY pgrst, 'reload schema';
