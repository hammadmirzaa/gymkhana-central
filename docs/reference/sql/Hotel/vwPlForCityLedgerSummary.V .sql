CREATE view vwPlForCityLedgerSummary as
select cdate,sum(pl) as pl 
from vwPlForCityLedger
group by cdate


