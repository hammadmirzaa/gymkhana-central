CREATE view vwPaymentSummary as
select cdate,sum(dr-cr) as payment,sum(discount) as discount
from vwPayment
group by cdate

