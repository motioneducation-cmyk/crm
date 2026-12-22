-- 21b · "Raise to Finance" button only for the center's Ops POC / editors; after raising, the Finance owner (and they) may take it back.
do $p$ declare d text; n text; begin
  d := pg_get_functiondef('ct_board(text,uuid)'::regprocedure);
  n := replace(d, $o$and (na_ok or t.owner_id = ctx->>'pid' or cs.ops_poc_id = ctx->>'pid' or ctx->>'role'='finance'),$o$,
                  $o$and (na_ok or cs.ops_poc_id = ctx->>'pid' or (t.raised_fin and t.owner_id = ctx->>'pid')),$o$);
  if n = d then raise exception 'patch ct_board (21b) failed'; end if; execute n;
end $p$;
