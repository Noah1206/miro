ALTER TABLE public.user_settings ADD COLUMN IF NOT EXISTS unveil_level text NOT NULL DEFAULT 'max' CHECK (unveil_level IN ('soft', 'direct', 'max'));
