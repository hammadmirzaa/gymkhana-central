CREATE view vwPaymentForCityLedgerSummary as
select cdate,sum(dr-cr) as payment,sum(discount) as discount
from vwPaymentForCityLedger
group by cdate

