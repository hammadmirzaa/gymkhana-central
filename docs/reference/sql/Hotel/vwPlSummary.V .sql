CREATE view vwPlSummary as
select cdate,sum(pl) as pl 
from vwPl
group by cdate

