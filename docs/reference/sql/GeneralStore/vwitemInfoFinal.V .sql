CREATE view vwitemInfoFinal as
select sno, sum(rate) as Rate from vwitemInfo group by sno
