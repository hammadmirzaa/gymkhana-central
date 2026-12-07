CREATE view vwdSaleForCityLedgerSummary as
(
 select cdate,sum(FB)+sum(room)+sum(parsal)+sum(staff)+sum(banq)-sum(discount)+sum(service)+sum(rent)+sum(extra)+sum(laundry)+sum(amount)as sales
 from vwdSaleForCityLedger
 group by cdate
)

